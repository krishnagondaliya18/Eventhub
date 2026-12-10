const cluster   = require('cluster');
const os        = require('os');
const mongoose  = require('mongoose');
const dotenv    = require('dotenv');
const app       = require('./app');
const connectDB = require('./config/db');
const cache     = require('./utils/cache');

dotenv.config();

const PORT = process.env.PORT || 5000;
const CLUSTER_ENABLED = process.env.ENABLE_CLUSTER === 'true';

// ── Auto-complete past events every 10 seconds ──
const autoCompleteEvents = async () => {
  try {
    const Event = require('./models/Event');
    const result = await Event.updateMany(
      { date: { $lt: new Date() }, status: 'active' },
      { $set: { status: 'completed' } }
    );
    if (result.modifiedCount > 0) {
      await cache.invalidateEventCaches();
    }
  } catch (err) {
    console.error('Auto-complete error:', err.message);
  }
};

function startBackgroundSchedulers() {
  autoCompleteEvents();
  const timer = setInterval(autoCompleteEvents, 10 * 1000);
  const { startReminderScheduler } = require('./utils/reminderScheduler');
  startReminderScheduler();
  return timer;
}

if (CLUSTER_ENABLED && cluster.isPrimary) {
  const workerCount = Math.min(Math.max(1, os.cpus().length), 4);
  console.log(`[Cluster] Primary PID ${process.pid} spawning ${workerCount} HTTP workers...`);

  connectDB();
  const schedulerTimer = startBackgroundSchedulers();

  let shuttingDown = false;
  for (let i = 0; i < workerCount; i += 1) {
    cluster.fork();
  }

  cluster.on('exit', (worker, code, signal) => {
    if (!shuttingDown) {
      console.warn(`[Cluster] Worker ${worker.process.pid} exited (${signal || code}), reforking...`);
      cluster.fork();
    }
  });

  const shutdownPrimary = async () => {
    shuttingDown = true;
    clearInterval(schedulerTimer);
    for (const id of Object.keys(cluster.workers)) {
      cluster.workers[id].kill('SIGTERM');
    }
    await cache.close();
    await mongoose.connection.close().catch(() => {});
    process.exit(0);
  };

  process.on('SIGINT', shutdownPrimary);
  process.on('SIGTERM', shutdownPrimary);
} else {
  connectDB();
  const schedulerTimer = CLUSTER_ENABLED ? null : startBackgroundSchedulers();

  const server = app.listen(PORT, () => {
    console.log(`EventHub Server running on http://localhost:${PORT} (PID: ${process.pid})`);
  });

  const shutdown = async () => {
    if (schedulerTimer) clearInterval(schedulerTimer);
    server.close(async () => {
      await cache.close();
      await mongoose.connection.close().catch(() => {});
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
