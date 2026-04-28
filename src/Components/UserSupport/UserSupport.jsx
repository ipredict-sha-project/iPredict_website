import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MessageCircle, Mail, Phone, Clock, CheckCircle, AlertTriangle, Shield } from 'lucide-react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { onValue, push, query as databaseQuery, orderByChild, equalTo, ref, set } from 'firebase/database';
import { database } from '../../firebase';
import { generateSupportAgentReply, SUPPORT_AGENT_SYSTEM_PROMPT } from '../../utils/supportAgent';

function UserSupport() {
  const {
    users = [],
    supportTickets = [],
    settings = null,
    addSupportTicket,
  } = useData() || {};
  const { currentUser } = useAuth();
  const isPreviewMode = currentUser?.role && currentUser.role !== 'User';

  const [form, setForm] = useState({
    subject: '',
    category: 'General',
    priority: 'Medium',
    description: '',
  });
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [chatStatus, setChatStatus] = useState('');
  const chatSectionRef = useRef(null);
  const chatInputRef = useRef(null);
  const chatListRef = useRef(null);

  const normalizedCurrentEmail = String(currentUser?.email || '').toLowerCase();
  const normalizedCurrentUid = String(currentUser?.uid || '');

  const scopedTickets = useMemo(
    () => supportTickets.filter((ticket) => {
      const ticketUid = String(ticket?.requesterUid || '');
      const ticketEmail = String(ticket?.requesterEmail || '').toLowerCase();
      return (ticketUid && ticketUid === normalizedCurrentUid)
        || (ticketEmail && ticketEmail === normalizedCurrentEmail);
    }),
    [supportTickets, normalizedCurrentUid, normalizedCurrentEmail],
  );

  const visibleTickets = scopedTickets.slice(0, 10);

  const isSupportRole = (role) => {
    const normalized = String(role || '').toLowerCase();
    return normalized === 'admin' || normalized === 'super admin';
  };

  const supportAgents = users.filter((user) => isSupportRole(user?.role));
  const onlineAgents = supportAgents.filter((user) => Boolean(user?.isOnline));
  const onlineAgentNames = onlineAgents.map((user) => user?.name || user?.email || user?.id).filter(Boolean);

  const recentSupportReply = chatMessages
    .slice()
    .reverse()
    .find((message) => isSupportRole(message?.senderRole));

  const supportRecentlyActive = Number(recentSupportReply?.createdAt || 0) > 0
    && ((Date.now() / 1000) - Number(recentSupportReply.createdAt)) < 900;
  const supportAvailable = onlineAgents.length > 0 || supportRecentlyActive;

  const supportStats = {
    total: scopedTickets.length,
    open: scopedTickets.filter((ticket) => String(ticket.status || '').toLowerCase() === 'open').length,
    inProgress: scopedTickets.filter((ticket) => String(ticket.status || '').toLowerCase() === 'in progress').length,
    resolved: scopedTickets.filter((ticket) => String(ticket.status || '').toLowerCase() === 'resolved').length,
    highPriority: scopedTickets.filter((ticket) => String(ticket.priority || '').toLowerCase() === 'high').length,
  };

  const getTimeAgo = (timestamp) => {
    if (!timestamp) return 'Unknown';
    const diff = (Date.now() / 1000) - Number(timestamp);
    if (diff < 60) return `${Math.floor(diff)} sec ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
    return `${Math.floor(diff / 86400)} days ago`;
  };

  useEffect(() => {
    if (!currentUser?.uid) {
      setChatMessages([]);
      return undefined;
    }

    const chatRef = databaseQuery(ref(database, 'support_chat_messages'), orderByChild('conversationOwnerUid'), equalTo(currentUser.uid));
    const unsubscribe = onValue(chatRef, (snapshot) => {
      const raw = snapshot.val() || {};
      const messages = Object.entries(raw)
        .map(([id, message]) => ({
          id,
          senderUid: message?.senderUid || '',
          senderName: message?.senderName || 'Support User',
          senderEmail: message?.senderEmail || '',
          senderRole: message?.senderRole || 'User',
          conversationOwnerUid: message?.conversationOwnerUid || '',
          conversationOwnerEmail: message?.conversationOwnerEmail || '',
          ticketId: message?.ticketId || '',
          text: message?.text || '',
          createdAt: Number(message?.createdAt || 0),
        }))
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(-80);

      setChatMessages(messages);
    });

    return unsubscribe;
  }, [currentUser?.uid]);

  useEffect(() => {
    const node = chatListRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [chatMessages]);

  const sendChatMessage = async (event) => {
    event.preventDefault();
    const text = String(chatInput || '').trim();
    if (!text) return;

    if (!currentUser?.uid) {
      setChatStatus('Sign in first to send messages.');
      return;
    }

    setChatSending(true);
    setChatStatus('');

    try {
      const activeTicketId = String(scopedTickets[0]?.id || '');
      const chatRef = push(ref(database, 'support_chat_messages'));
      await set(chatRef, {
        id: chatRef.key,
        text,
        senderUid: currentUser?.uid || '',
        senderName: currentUser?.name || currentUser?.email || 'Support User',
        senderEmail: currentUser?.email || '',
        senderRole: currentUser?.role || 'User',
        conversationOwnerUid: normalizedCurrentUid,
        conversationOwnerEmail: normalizedCurrentEmail,
        ticketId: activeTicketId,
        createdAt: Math.floor(Date.now() / 1000),
        _syncOrigin: 'web',
        updatedBy: 'web',
      });

      setChatInput('');

      const hasOpenTicket = scopedTickets.some((ticket) => {
        const ticketStatus = String(ticket?.status || '').toLowerCase();
        return ticketStatus === 'open' || ticketStatus === 'in progress';
      });

      const assistantReply = generateSupportAgentReply({
        message: text,
        supportAvailable,
        onlineAgentsCount: onlineAgents.length,
        hasOpenTicket,
        requesterIsSupportAgent: false,
      });

      const assistantRef = push(ref(database, 'support_chat_messages'));
      await set(assistantRef, {
        id: assistantRef.key,
        text: assistantReply.text,
        senderUid: currentUser?.uid || '',
        senderName: 'iPredict Support Assistant',
        senderEmail: 'support-bot@ipredict.local',
        senderRole: 'System',
        conversationOwnerUid: normalizedCurrentUid,
        conversationOwnerEmail: normalizedCurrentEmail,
        ticketId: activeTicketId,
        systemPrompt: SUPPORT_AGENT_SYSTEM_PROMPT,
        createdAt: Math.floor(Date.now() / 1000),
        _syncOrigin: 'web',
        updatedBy: 'web',
      });

      if (assistantReply.autoCreateTicket && typeof addSupportTicket === 'function') {
        const createdTicketId = await addSupportTicket({
          subject: assistantReply.ticketSuggestion.subject,
          category: assistantReply.ticketSuggestion.category,
          priority: assistantReply.ticketSuggestion.priority,
          description: `${assistantReply.ticketSuggestion.description}\n\nOriginal message:\n${text}`,
        });

        setChatStatus(`Support assistant created ticket ${createdTicketId || ''} for your follow-up.`.trim());
      } else if (!supportAvailable) {
        setChatStatus('Support assistant logged your message. The support team will follow up when agents are online.');
      } else {
        setChatStatus(`Support team is online (${onlineAgents.length} agent${onlineAgents.length > 1 ? 's' : ''}).`);
      }
    } catch (error) {
      setChatStatus(error?.message || 'Unable to send message right now.');
    } finally {
      setChatSending(false);
    }
  };

  const openLiveChat = () => {
    chatSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => {
      chatInputRef.current?.focus();
    }, 250);
  };

  const formatDueCountdown = (timestamp) => {
    if (!timestamp) return 'No SLA';
    const now = Math.floor(Date.now() / 1000);
    const diffSeconds = Number(timestamp) - now;
    const absSeconds = Math.abs(diffSeconds);
    const hours = Math.floor(absSeconds / 3600);
    const minutes = Math.floor((absSeconds % 3600) / 60);
    const compact = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;

    if (diffSeconds < 0) {
      return `Overdue ${compact}`;
    }

    return `Due in ${compact}`;
  };

  const getTicketSlaTone = (ticket) => {
    const status = String(ticket?.status || '').toLowerCase();
    if (status === 'resolved') {
      return { label: 'Resolved', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    }

    const target = Number(ticket?.resolutionDueAt || ticket?.firstResponseDueAt || 0);
    if (!target) {
      return { label: 'No SLA', tone: 'bg-slate-50 text-slate-600 border-slate-200' };
    }

    const overdue = target <= Math.floor(Date.now() / 1000);
    if (overdue) {
      return { label: formatDueCountdown(target), tone: 'bg-red-50 text-red-700 border-red-200' };
    }

    return { label: formatDueCountdown(target), tone: 'bg-amber-50 text-amber-700 border-amber-200' };
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!form.subject.trim() || !form.description.trim()) {
      setStatusMessage('Please fill in the subject and description.');
      return;
    }

    if (typeof addSupportTicket !== 'function') {
      setStatusMessage('Support ticket creation is unavailable right now.');
      return;
    }

    setSaving(true);
    setStatusMessage('');

    try {
      await addSupportTicket({
        subject: form.subject.trim(),
        category: form.category,
        priority: form.priority,
        description: form.description.trim(),
      });

      setForm({
        subject: '',
        category: 'General',
        priority: 'Medium',
        description: '',
      });
      setStatusMessage('Ticket submitted successfully. Support team will follow up shortly.');
    } catch (error) {
      setStatusMessage(error?.message || 'Failed to submit ticket.');
    } finally {
      setSaving(false);
    }
  };

  const systemSettings = settings?.system || settings || {};
  const supportSettings = systemSettings?.support || {};
  const firstResponseSla = Number(supportSettings?.firstResponseSlaMinutes || 15);
  const resolutionSla = Number(supportSettings?.resolutionSlaMinutes || 240);

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 motion-fade-up">
      <div className="max-w-[1600px] mx-auto px-6 py-8 pb-32 space-y-8">
        <div className="flex flex-col items-center mb-10">
          <div className="w-24 h-24 mb-6 flex items-center justify-center">
            <Shield className="w-16 h-16 text-blue-600" />
          </div>
          <h1 className="text-3xl font-bold text-slate-900 text-center mb-2">iPredict User Support</h1>
          <p className="text-slate-500 text-center">Submit your issue and track your ticket status in one place</p>
        </div>

        {isPreviewMode && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
            You are viewing this page in preview mode as {currentUser?.role}. Real users with role User will see the same interface.
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <ContactCard
            icon={MessageCircle}
            title="Live Chat"
            sub={supportAvailable ? 'Support team is available now' : 'Support team currently offline'}
            action={(
              <button
                type="button"
                onClick={openLiveChat}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${supportAvailable ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100'}`}
              >
                <span className={`w-2 h-2 rounded-full ${supportAvailable ? 'bg-emerald-500' : 'bg-orange-500'}`}></span>
                {supportAvailable ? `Open Live Chat (${chatMessages.length})` : 'Leave Message For Follow-up'}
              </button>
            )}
          />
          <ContactCard
            icon={MessageCircle}
            title="My Tickets"
            sub="Track your submitted requests"
            action={<span className="text-sm font-medium text-blue-600">{supportStats.total} total tickets</span>}
          />
          <ContactCard
            icon={Mail}
            title="Email Support"
            sub="Response within 24h"
            action={<a href="mailto:ipredict.sha.project@gmail.com" className="text-sm font-medium text-blue-600 hover:underline">ipredict.sha.project@gmail.com</a>}
          />
          <ContactCard
            icon={Phone}
            title="Phone Support"
            sub="Saturday to Thursday, 9 AM to 6 PM"
            action={<a href="tel:+201000000000" className="text-sm font-medium text-blue-600 hover:underline">+20 (100) 000-0000</a>}
          />
          <ContactCard
            icon={Clock}
            title="SLA Targets"
            sub="Expected response times"
            action={<span className="text-sm font-medium text-blue-600">First response: {firstResponseSla}m • Resolve: {resolutionSla}m</span>}
          />
        </div>

        <div ref={chatSectionRef} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-xl font-bold text-slate-900">Live Support Chat</h3>
              <p className="text-slate-500 text-sm mt-1">Realtime support thread linked to your account and tickets.</p>
              <p className="text-xs text-blue-700 mt-1">Support assistant is enabled for instant triage and follow-up guidance.</p>
              {onlineAgentNames.length > 0 ? (
                <p className="text-xs text-emerald-700 mt-1">Online agents: {onlineAgentNames.join(', ')}</p>
              ) : (
                <p className="text-xs text-orange-700 mt-1">No live agents online now. Messages are saved and can be auto-converted to tickets.</p>
              )}
            </div>
            <span className={`text-xs font-medium px-2.5 py-1 rounded-full border ${supportAvailable ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-orange-700 bg-orange-50 border-orange-200'}`}>
              {supportAvailable ? 'Support Available' : 'Offline - Async Mode'}
            </span>
          </div>

          <div ref={chatListRef} className="h-72 overflow-y-auto border border-slate-200 rounded-xl bg-slate-50 p-4 space-y-3">
            {chatMessages.length === 0 ? (
              <div className="text-sm text-slate-500 text-center py-10">No messages yet. Start the conversation.</div>
            ) : (
              chatMessages.map((message) => {
                const mine = message.senderRole !== 'System' && (
                  (message.senderUid && message.senderUid === normalizedCurrentUid)
                  || ((message.senderEmail || '').toLowerCase() === normalizedCurrentEmail)
                );
                return (
                  <div key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm border ${mine ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-800 border-slate-200'}`}>
                      <div className={`text-[11px] mb-1 ${mine ? 'text-blue-100' : 'text-slate-500'}`}>
                        {message.senderName} • {message.senderRole}
                      </div>
                      <div>{message.text}</div>
                      <div className={`text-[10px] mt-1 ${mine ? 'text-blue-100' : 'text-slate-400'}`}>
                        {getTimeAgo(message.createdAt)}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {chatStatus && (
            <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-700">
              {chatStatus}
            </div>
          )}

          <form onSubmit={sendChatMessage} className="mt-4 flex gap-3">
            <input
              ref={chatInputRef}
              type="text"
              value={chatInput}
              onChange={(event) => setChatInput(event.target.value)}
              placeholder="Write a message to support team..."
              className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={chatSending || !chatInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              Send
            </button>
          </form>

          {!currentUser?.uid && (
            <div className="mt-3 rounded-lg border border-orange-200 bg-orange-50 px-4 py-2 text-xs text-orange-700">
              Sign in to send chat messages.
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm">
            <div className="mb-6">
              <h3 className="text-xl font-bold text-slate-900">Submit a Support Ticket</h3>
              <p className="text-slate-500 text-sm mt-1">Send issue details directly to support queue</p>
            </div>

            {statusMessage && (
              <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-700">
                {statusMessage}
              </div>
            )}

            <form className="space-y-4" onSubmit={handleSubmit}>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">Subject</label>
                <input
                  type="text"
                  value={form.subject}
                  onChange={(e) => setForm((prev) => ({ ...prev, subject: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Brief summary of the issue"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option>General</option>
                    <option>Device</option>
                    <option>Sensor</option>
                    <option>Account</option>
                    <option>Alert</option>
                    <option>Analytics</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Priority</label>
                  <select
                    value={form.priority}
                    onChange={(e) => setForm((prev) => ({ ...prev, priority: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option>Low</option>
                    <option>Medium</option>
                    <option>High</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-2">Description</label>
                <textarea
                  rows="5"
                  value={form.description}
                  onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="Describe the issue and include useful details"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <MessageCircle className="w-4 h-4" />
                {saving ? 'Submitting...' : 'Submit Ticket'}
              </button>
            </form>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-8">
            <div className="mb-6">
              <h3 className="text-xl font-bold text-slate-900">My Ticket Overview</h3>
              <p className="text-slate-500 text-sm mt-1">Realtime summary for your support requests</p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <QueueStatCard label="Total" value={supportStats.total} tone="blue" />
              <QueueStatCard label="Open" value={supportStats.open} tone="orange" />
              <QueueStatCard label="In Progress" value={supportStats.inProgress} tone="amber" />
              <QueueStatCard label="Resolved" value={supportStats.resolved} tone="green" />
            </div>

            <div className="mt-5 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              High priority tickets awaiting action: <span className="font-semibold">{supportStats.highPriority}</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="p-8 pb-4">
            <h3 className="text-xl font-bold text-slate-900">My Recent Tickets</h3>
            <p className="text-slate-500 text-sm mt-1">Only tickets created by your account are shown</p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-slate-50 border-b border-slate-100 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="px-8 py-4">Ticket ID</th>
                  <th className="px-8 py-4">Subject</th>
                  <th className="px-8 py-4">Priority</th>
                  <th className="px-8 py-4">Status</th>
                  <th className="px-8 py-4">Assigned To</th>
                  <th className="px-8 py-4">SLA</th>
                  <th className="px-8 py-4">Last Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleTickets.length > 0 ? (
                  visibleTickets.map((ticket) => (
                    <UserTicketRow
                      key={ticket.firebaseKey || ticket.id}
                      ticket={ticket}
                      updated={getTimeAgo(ticket.updatedAt || ticket.createdAt)}
                      getSlaTone={getTicketSlaTone}
                    />
                  ))
                ) : (
                  <tr>
                    <td colSpan="7" className="px-8 py-12 text-center text-slate-500">
                      No tickets yet. Submit your first support request above.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function ContactCard({ icon: IconComponent, title, sub, action }) {
  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col h-full">
      <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center mb-4 text-blue-600">
        {React.createElement(IconComponent, { className: 'w-5 h-5' })}
      </div>
      <h4 className="font-semibold text-slate-900 mb-1">{title}</h4>
      <p className="text-xs text-slate-500 mb-4">{sub}</p>
      <div className="mt-auto pt-2">{action}</div>
    </div>
  );
}

function QueueStatCard({ label, value, tone = 'blue' }) {
  const toneStyles = {
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
    orange: 'bg-orange-50 text-orange-700 border-orange-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    green: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  };

  return (
    <div className={`rounded-xl border px-4 py-3 ${toneStyles[tone] || toneStyles.blue}`}>
      <div className="text-xs uppercase tracking-wider font-medium">{label}</div>
      <div className="text-2xl font-bold mt-1">{value}</div>
    </div>
  );
}

function UserTicketRow({ ticket, updated, getSlaTone }) {
  const priorityStyles = {
    High: 'bg-red-50 text-red-700 border-red-100',
    Medium: 'bg-orange-50 text-orange-700 border-orange-100',
    Low: 'bg-blue-50 text-blue-700 border-blue-100',
  };

  const statusStyles = {
    Open: 'bg-blue-50 text-blue-700 border-blue-200',
    'In Progress': 'bg-orange-50 text-orange-700 border-orange-200',
    Resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  };

  const id = ticket?.id;
  const subject = ticket?.subject;
  const priority = ticket?.priority;
  const status = ticket?.status;
  const assignee = ticket?.assignedAgentName || ticket?.assignedTo || 'Pending assignment';
  const slaMeta = getSlaTone?.(ticket) || { label: 'No SLA', tone: 'bg-slate-50 text-slate-600 border-slate-200' };

  return (
    <tr className="hover:bg-slate-50 transition-colors">
      <td className="px-8 py-4 text-sm font-medium text-slate-900">{id}</td>
      <td className="px-8 py-4 text-sm text-slate-600">{subject}</td>
      <td className="px-8 py-4">
        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium border ${priorityStyles[priority] || priorityStyles.Medium}`}>
          {priority}
        </span>
      </td>
      <td className="px-8 py-4">
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${statusStyles[status] || statusStyles.Open}`}>
          {status === 'Resolved' ? <CheckCircle className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
          {status}
        </span>
      </td>
      <td className="px-8 py-4 text-xs text-slate-700">{assignee}</td>
      <td className="px-8 py-4">
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${slaMeta.tone}`}>
          <Clock className="w-3 h-3" /> {slaMeta.label}
        </span>
      </td>
      <td className="px-8 py-4 text-sm text-slate-500">{updated}</td>
    </tr>
  );
}

export default UserSupport;
