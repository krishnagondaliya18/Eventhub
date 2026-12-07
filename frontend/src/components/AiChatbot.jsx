import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import './AiChatbot.css';

const formatTime = () => {
  const d = new Date();
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const renderMarkdown = (text) => {
  if (!text) return '';
  let html = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // Headings
  html = html.replace(/^###\s+(.*)$/gm, '<h3 class="ai-md-h3">$1</h3>');
  html = html.replace(/^####\s+(.*)$/gm, '<h4 class="ai-md-h4">$1</h4>');
  // Bold **text**
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  // Italic *text*
  html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');
  // Links [text](url)
  html = html.replace(
    /\[(.*?)\]\((.*?)\)/g,
    '<a href="$2" class="ai-link" target="_blank" rel="noopener noreferrer">$1</a>'
  );
  // Bullet lists
  html = html.replace(/^\s*[-•]\s+(.*)$/gm, '<li class="ai-li">$1</li>');
  // Numbered lists
  html = html.replace(/^\s*\d+\.\s+(.*)$/gm, '<li class="ai-li">$1</li>');
  // Line breaks
  html = html.replace(/\n/g, '<br/>');

  return html;
};

export const AiChatbot = () => {
  const { user, isLoggedIn } = useAuth();
  const navigate = useNavigate();

  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [inputMessage, setInputMessage] = useState('');

  // Voice Input state
  const [isListening, setIsListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState('en-IN');
  const recognitionRef = useRef(null);

  // Auto-redirect banner state
  const [pendingRedirect, setPendingRedirect] = useState(null);
  const redirectTimerRef = useRef(null);

  // Support ticket inline form state
  const [supportForm, setSupportForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
    subject: 'Payment / Booking Assistance',
    message: ''
  });
  const [supportSubmitting, setSupportSubmitting] = useState(false);
  const [supportSuccess, setSupportSuccess] = useState(false);

  const [messages, setMessages] = useState([
    {
      sender: 'ai',
      text: 'Hello! 👋 Welcome to **EventHub AI Concierge**.\n\nAsk me in **English, Gujarati, or Hinglish**! I know all **live events, Bestsellers, prices, seats & policies**:\n- 🔥 **Bestseller & Live Events:** *"Show Bestsellers"* or *"Surat ma 500 ni niche events"*\n- 🎟️ **Instant Book Redirect:** *"Book 2 tickets for Sunburn Arena"*\n- 🗓️ **Weekend Planner:** *"Plan my weekend under ₹1500"*\n- ⚖️ **Compare Events:** *"Compare Arijit Singh and Sunburn"*\n- 📄 **My Bookings & PDF Pass:** *"Check my bookings"*',
      time: formatTime()
    }
  ]);

  const messagesEndRef = useRef(null);

  useEffect(() => {
    if (user) {
      setSupportForm((prev) => ({
        ...prev,
        name: prev.name || user.name || '',
        email: prev.email || user.email || ''
      }));
    }
  }, [user]);

  const quickPrompts = [
    { label: '🔥 Bestseller Events', prompt: 'Show top Bestseller events right now' },
    { label: '🗓️ Plan My Weekend', prompt: 'Plan my weekend events under ₹1500' },
    { label: '🎟️ My Bookings', prompt: 'Check my bookings and ticket status' },
    { label: '📍 Surat Events', prompt: 'Surat ma koi event chhe under 500?' },
    { label: '💸 Refund Policy', prompt: 'What is the full refund and cancellation policy?' },
    { label: '💳 Razorpay UPI', prompt: 'What Razorpay UPI and payment options are supported?' },
    { label: '🛠️ Payment Issue', prompt: 'My payment deducted but ticket not received, raise support ticket' }
  ];

  const scrollToBottom = () => {
    setTimeout(() => {
      const container = document.getElementById('ai-chat-body');
      if (container) {
        container.scrollTop = container.scrollHeight;
      }
    }, 60);
  };

  useEffect(() => {
    if (isOpen && !isMinimized) {
      scrollToBottom();
    }
  }, [messages, isOpen, isMinimized, pendingRedirect]);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch {}
      }
    };
  }, []);

  const toggleChat = () => {
    setIsOpen(!isOpen);
    if (!isOpen) setIsMinimized(false);
  };

  const clearChat = () => {
    cancelAutoRedirect();
    setSupportSuccess(false);
    setMessages([
      {
        sender: 'ai',
        text: 'Chat cleared! Ask about **🔥 Bestsellers**, city/budget events, weekend plans, your bookings, or Razorpay support anytime.',
        time: formatTime()
      }
    ]);
  };

  const cancelAutoRedirect = () => {
    if (redirectTimerRef.current) {
      clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = null;
    }
    setPendingRedirect(null);
  };

  const navigateToPath = (path) => {
    cancelAutoRedirect();
    if (!path) return;
    navigate(path);
    setIsOpen(false);
  };

  const handleVoiceInput = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Voice search is supported in Chrome, Edge, and modern mobile browsers.');
      return;
    }

    if (isListening && recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
      setIsListening(false);
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = voiceLang;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        setInputMessage(transcript.trim());
        handleSend(transcript.trim());
      }
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);

    recognitionRef.current = recognition;
    recognition.start();
  };

  const handleDownloadBookingPdf = async (booking) => {
    if (!booking?._id) return;
    try {
      const res = await api.get(`/bookings/${booking._id}/ticket-pdf`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `EventHub-Ticket-${booking.bookingId || booking._id}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch {
      navigateToPath('/bookings');
    }
  };

  const handleSupportSubmit = async (e) => {
    e.preventDefault();
    if (!supportForm.email.trim() || !supportForm.message.trim()) return;
    setSupportSubmitting(true);
    try {
      await api.post('/queries', {
        name: supportForm.name.trim() || 'EventHub User',
        email: supportForm.email.trim(),
        subject: supportForm.subject.trim() || 'AI Concierge Escalation',
        category: 'Payment / Support',
        message: supportForm.message.trim()
      });
      setSupportSuccess(true);
      setSupportForm((prev) => ({ ...prev, message: '' }));
    } catch (err) {
      alert(err.response?.data?.message || 'Could not submit support ticket. Please use Contact Us.');
    } finally {
      setSupportSubmitting(false);
    }
  };

  const handleSend = async (textToSend) => {
    const text = (textToSend || inputMessage).trim();
    if (!text || isLoading) return;

    cancelAutoRedirect();
    setSupportSuccess(false);

    const userMsg = {
      sender: 'user',
      text,
      time: formatTime()
    };

    const historySnapshot = messages.slice(-6).map((m) => ({
      role: m.sender === 'user' ? 'user' : 'model',
      text: m.text
    }));

    setMessages((prev) => [...prev, userMsg]);
    setInputMessage('');
    setIsLoading(true);

    try {
      const res = await api.post('/ai/chat', {
        message: text,
        history: historySnapshot,
        role: user?.role || 'user'
      });

      const data = res.data || {};
      const reply = data.reply || data.response || 'How can I assist you with EventHub today?';

      const aiMessage = {
        sender: 'ai',
        text: reply,
        events: data.events || [],
        redirect: data.redirect || null,
        comparison: data.comparison || null,
        bookings: data.bookings || [],
        supportEscalation: Boolean(data.supportEscalation),
        provider: data.provider || '',
        time: formatTime()
      };

      setMessages((prev) => [...prev, aiMessage]);

      if (data.redirect?.autoRedirect && data.redirect?.path) {
        setPendingRedirect(data.redirect);
        redirectTimerRef.current = setTimeout(() => {
          navigateToPath(data.redirect.path);
        }, 1600);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: 'Sorry, I encountered a temporary connection issue. Please check your network or try again shortly.',
          time: formatTime()
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleMessageClick = (e) => {
    const target = e.target;
    if (target.tagName === 'A' && target.getAttribute('href')?.startsWith('/')) {
      e.preventDefault();
      navigateToPath(target.getAttribute('href'));
    }
  };

  return (
    <>
      {/* FLOATING TRIGGER BUTTON */}
      {!isOpen && (
        <div className="ai-trigger-wrapper">
          <button className="ai-trigger-btn" onClick={toggleChat} title="EventHub AI Help & Support">
            <span className="material-icons trigger-icon">auto_awesome</span>
            <span className="trigger-label">Help &amp; Support</span>
            <span className="trigger-pulse"></span>
          </button>
        </div>
      )}

      {/* CHAT WINDOW */}
      {isOpen && (
        <div className={`ai-chat-window open ${isMinimized ? 'minimized' : ''}`}>
          {/* HEADER */}
          <div className="ai-chat-header" onClick={() => setIsMinimized(!isMinimized)}>
            <div className="ai-header-left">
              <div className="ai-avatar-ring">
                <span className="material-icons">smart_toy</span>
              </div>
              <div>
                <h4 className="ai-header-title">EventHub AI Concierge</h4>
                <span className="ai-header-status">
                  <span className="status-dot"></span> Gemini + HuggingFace • Live Events
                </span>
              </div>
            </div>

            <div className="ai-header-actions" onClick={(e) => e.stopPropagation()}>
              <button
                className="ai-lang-toggle"
                onClick={() => setVoiceLang(voiceLang === 'en-IN' ? 'gu-IN' : 'en-IN')}
                title="Switch Voice Language (English / Gujarati)"
              >
                {voiceLang === 'en-IN' ? 'EN' : 'GU'}
              </button>
              <button className="ai-hbtn" onClick={clearChat} title="Clear Chat">
                <span className="material-icons">delete_sweep</span>
              </button>
              <button
                className="ai-hbtn"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsMinimized(!isMinimized);
                }}
                title="Minimize"
              >
                <span className="material-icons">{isMinimized ? 'expand_less' : 'expand_more'}</span>
              </button>
              <button className="ai-hbtn close-btn" onClick={toggleChat} title="Close">
                <span className="material-icons">close</span>
              </button>
            </div>
          </div>

          {/* BODY (HIDDEN IF MINIMIZED) */}
          {!isMinimized && (
            <div className="ai-chat-body" id="ai-chat-body">
              {/* QUICK SUGGESTIONS */}
              <div className="ai-quick-prompts-bar">
                <span className="quick-title">Quick Actions:</span>
                <div className="quick-scroll">
                  {quickPrompts.map((item) => (
                    <button
                      key={item.label}
                      className="quick-chip-btn"
                      onClick={() => handleSend(item.prompt)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* AUTO-REDIRECT TOAST */}
              {pendingRedirect && (
                <div className="ai-redirect-toast">
                  <span>🚀 Redirecting to <strong>{pendingRedirect.label}</strong>...</span>
                  <div className="ai-redirect-toast-btns">
                    <button onClick={() => navigateToPath(pendingRedirect.path)}>Go Now</button>
                    <button className="cancel" onClick={cancelAutoRedirect}>Stay</button>
                  </div>
                </div>
              )}

              {/* MESSAGES LIST */}
              <div className="ai-messages-flow">
                {messages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`ai-msg-row ${msg.sender === 'user' ? 'user-row' : 'ai-row'}`}
                  >
                    {msg.sender === 'ai' && (
                      <div className="ai-msg-avatar">
                        <span className="material-icons">smart_toy</span>
                      </div>
                    )}
                    <div className="ai-msg-bubble">
                      <div
                        className="ai-msg-content"
                        dangerouslySetInnerHTML={{ __html: renderMarkdown(msg.text) }}
                        onClick={handleMessageClick}
                      />

                      {/* SIDE-BY-SIDE COMPARISON TABLE */}
                      {msg.comparison && msg.comparison.length >= 2 && (
                        <div className="ai-compare-card">
                          <div className="ai-compare-grid">
                            {msg.comparison.map((ev) => (
                              <div key={ev._id} className="ai-compare-col">
                                <span className="cmp-cat">{ev.category}</span>
                                <strong>{ev.title}</strong>
                                <span className="cmp-price">{ev.isFree ? 'FREE' : `₹${ev.price}`}</span>
                                <span className="cmp-meta">📍 {ev.location}</span>
                                <span className="cmp-meta">🎟️ {ev.availableTickets} left</span>
                                {ev.isBestseller && <span className="cmp-best">🔥 Bestseller</span>}
                                <button
                                  type="button"
                                  className="ai-card-book-btn"
                                  onClick={() => navigateToPath(`/events/${ev._id}`)}
                                >
                                  Open →
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* RICH EVENT CARDS */}
                      {msg.events && msg.events.length > 0 && !msg.comparison && (
                        <div className="ai-event-cards-list">
                          {msg.events.map((ev) => {
                            const targetUrl = `/events/${ev._id}${ev.requestedQty > 1 ? `?qty=${ev.requestedQty}` : ''}`;
                            return (
                              <div key={ev._id} className="ai-event-mini-card">
                                <img src={ev.image} alt={ev.title} className="ai-mini-thumb" />
                                <div className="ai-mini-body">
                                  <div className="ai-mini-badges">
                                    {ev.isBestseller && <span className="badge-best">🔥 Bestseller</span>}
                                    {ev.availableTickets > 0 && ev.availableTickets <= 40 && (
                                      <span className="badge-fast">⚡ {ev.availableTickets} left</span>
                                    )}
                                    <span className="badge-price">{ev.isFree ? 'FREE' : `₹${ev.price}`}</span>
                                  </div>
                                  <h5 className="ai-mini-title">{ev.title}</h5>
                                  <p className="ai-mini-meta">
                                    📅 {new Date(ev.date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })} • 📍 {ev.location}
                                  </p>
                                  <button
                                    type="button"
                                    className="ai-card-book-btn"
                                    onClick={() => navigateToPath(targetUrl)}
                                  >
                                    {ev.requestedQty > 1
                                      ? `Book ${ev.requestedQty} Tickets →`
                                      : 'View Event & Book →'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* USER LIVE BOOKINGS CARDS */}
                      {msg.bookings && msg.bookings.length > 0 && (
                        <div className="ai-bookings-list">
                          {msg.bookings.map((bk) => (
                            <div key={bk._id} className="ai-booking-mini-card">
                              <div className="ai-bk-top">
                                <strong>{bk.event?.title || 'Event Ticket'}</strong>
                                <span className={`ai-bk-status ${bk.status}`}>{bk.status}</span>
                              </div>
                              <p className="ai-bk-meta">
                                ID: #{bk.bookingId} • {bk.quantity} Ticket(s) • ₹{bk.totalAmount}
                              </p>
                              <div className="ai-bk-actions">
                                <button
                                  type="button"
                                  className="ai-card-book-btn"
                                  onClick={() => handleDownloadBookingPdf(bk)}
                                >
                                  📄 Download PDF Pass
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* 1-CLICK SUPPORT ESCALATION FORM */}
                      {msg.supportEscalation && (
                        <div className="ai-support-box">
                          {supportSuccess ? (
                            <div className="ai-support-done">
                              ✅ Support Ticket Submitted! Our admin team will email you shortly.
                            </div>
                          ) : (
                            <form onSubmit={handleSupportSubmit} className="ai-support-form">
                              <input
                                type="email"
                                placeholder="Your Email *"
                                value={supportForm.email}
                                onChange={(e) => setSupportForm({ ...supportForm, email: e.target.value })}
                                required
                              />
                              <input
                                type="text"
                                placeholder="Subject"
                                value={supportForm.subject}
                                onChange={(e) => setSupportForm({ ...supportForm, subject: e.target.value })}
                              />
                              <textarea
                                rows="2"
                                placeholder="Describe your payment or ticket issue..."
                                value={supportForm.message}
                                onChange={(e) => setSupportForm({ ...supportForm, message: e.target.value })}
                                required
                              />
                              <button type="submit" disabled={supportSubmitting} className="ai-card-book-btn">
                                {supportSubmitting ? 'Submitting Ticket...' : '📩 Submit Priority Ticket'}
                              </button>
                            </form>
                          )}
                        </div>
                      )}

                      {/* DIRECT REDIRECT ACTION PILL */}
                      {msg.redirect && msg.redirect.path && (
                        <button
                          type="button"
                          className="ai-redirect-pill-btn"
                          onClick={() => navigateToPath(msg.redirect.path)}
                        >
                          <span className="material-icons">open_in_new</span>
                          <span>{msg.redirect.label || 'Open Page'}</span>
                        </button>
                      )}

                      <span className="ai-msg-time">
                        {msg.time}
                        {msg.provider && ` • ${msg.provider.split(':')[0]}`}
                      </span>
                    </div>
                  </div>
                ))}

                {/* TYPING INDICATOR */}
                {isLoading && (
                  <div className="ai-msg-row ai-row">
                    <div className="ai-msg-avatar">
                      <span className="material-icons">smart_toy</span>
                    </div>
                    <div className="ai-msg-bubble typing-bubble">
                      <div className="typing-dots">
                        <span></span>
                        <span></span>
                        <span></span>
                      </div>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
            </div>
          )}

          {/* FOOTER / INPUT BAR (HIDDEN IF MINIMIZED) */}
          {!isMinimized && (
            <div className="ai-chat-footer">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend();
                }}
                className="ai-input-form"
              >
                <button
                  type="button"
                  className={`ai-mic-btn ${isListening ? 'listening' : ''}`}
                  onClick={handleVoiceInput}
                  title={`Voice Search (${voiceLang === 'en-IN' ? 'English/Hinglish' : 'Gujarati'})`}
                >
                  <span className="material-icons">{isListening ? 'mic' : 'mic_none'}</span>
                </button>
                <input
                  type="text"
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  placeholder={isListening ? 'Listening...' : 'Ask about events, bestsellers, bookings...'}
                  className="ai-input-field"
                  autoComplete="off"
                  disabled={isLoading}
                />
                <button
                  type="submit"
                  className="ai-send-btn"
                  disabled={!inputMessage.trim() || isLoading}
                  title="Send"
                >
                  <span className="material-icons">send</span>
                </button>
              </form>
              {isLoggedIn && (
                <span className="ai-login-hint">Signed in as {user?.name} • Live booking lookup active</span>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
};

export default AiChatbot;
