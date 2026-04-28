import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../../context/DataContext';
import { useAuth } from '../../context/AuthContext';
import { onValue, push, ref, set, query as databaseQuery, orderByChild, equalTo } from 'firebase/database';
import { database } from '../../firebase';
import { generateSupportAgentReply, SUPPORT_AGENT_SYSTEM_PROMPT } from '../../utils/supportAgent';
import {
  MessageCircle,
  Mail,
  Phone,
  Clock,
  CheckCircle,
  AlertTriangle,
  ChevronRight,
  Shield,
  Trash2,
} from 'lucide-react';

function Support() {
  const {
    users = [],
    supportTickets = [],
    settings = null,
    addSupportTicket,
    updateSupportTicketStatus,
    removeSupportTicket,
  } = useData() || {};
  const { currentUser } = useAuth();
  const [form, setForm] = useState({
    subject: '',
    category: 'General',
    priority: 'Medium',
    description: '',
  });
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  // SECURITY FIX: Replace window.confirm() with React modal
  const [deleteTarget, setDeleteTarget] = useState(null); // ticketId pending deletion
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [chatStatus, setChatStatus] = useState('');
  const [selectedConversationKey, setSelectedConversationKey] = useState('');
  const chatSectionRef = useRef(null);
  const chatInputRef = useRef(null);
  const chatListRef = useRef(null);

  const isSupportRole = (role) => {
    const normalized = String(role || '').toLowerCase();
    return normalized === 'admin' || normalized === 'super admin';
  };

  const normalizedCurrentEmail = String(currentUser?.email || '').toLowerCase();
  const normalizedCurrentUid = String(currentUser?.uid || '');
  const canManageTickets = isSupportRole(currentUser?.role);

  const scopedTickets = canManageTickets
    ? supportTickets
    : supportTickets.filter((ticket) => {
      const ticketUid = String(ticket?.requesterUid || '');
      const ticketEmail = String(ticket?.requesterEmail || '').toLowerCase();
      return (ticketUid && ticketUid === normalizedCurrentUid)
        || (ticketEmail && ticketEmail === normalizedCurrentEmail);
    });

  const getTimeAgo = (timestamp) => {
    if (!timestamp) return 'Unknown';
    const diff = (Date.now() / 1000) - Number(timestamp);
    if (diff < 60) return `${Math.floor(diff)} sec ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} hr ago`;
    return `${Math.floor(diff / 86400)} days ago`;
  };

  const visibleTickets = scopedTickets.slice(0, 8);
  const systemSettings = settings?.system || settings || {};
  const supportSettings = systemSettings?.support || {};
  const assistantAutoTicketsEnabled = supportSettings?.allowAssistantAutoTickets !== false;

  const supportStats = {
    total: scopedTickets.length,
    open: scopedTickets.filter((ticket) => String(ticket.status || '').toLowerCase() === 'open').length,
    inProgress: scopedTickets.filter((ticket) => String(ticket.status || '').toLowerCase() === 'in progress').length,
    resolved: scopedTickets.filter((ticket) => String(ticket.status || '').toLowerCase() === 'resolved').length,
    highPriority: scopedTickets.filter((ticket) => String(ticket.priority || '').toLowerCase() === 'high').length,
  };

  const recentTicketActivity = scopedTickets.slice(0, 8);
  const supportAgents = users.filter((user) => isSupportRole(user?.role));
  const onlineAgents = supportAgents.filter((user) => Boolean(user?.isOnline));
  const onlineAgentNames = onlineAgents.map((user) => user?.name || user?.email || user?.id).filter(Boolean);

  const conversationTargets = useMemo(() => {
    if (!canManageTickets) {
      return [];
    }

    const map = new Map();
    supportTickets.forEach((ticket) => {
      const uid = String(ticket?.requesterUid || '').trim();
      const email = String(ticket?.requesterEmail || '').toLowerCase().trim();
      const key = uid || email;
      if (!key) return;

      const updatedAt = Number(ticket?.updatedAt || ticket?.createdAt || 0);
      const current = map.get(key);
      if (current && current.updatedAt >= updatedAt) {
        return;
      }

      map.set(key, {
        key,
        uid,
        email,
        name: ticket?.requesterName || ticket?.requesterEmail || `Requester ${key.slice(0, 6)}`,
        latestTicketId: String(ticket?.id || ''),
        updatedAt,
      });
    });

    return Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }, [canManageTickets, supportTickets]);

  const selectedConversation = canManageTickets
    ? (conversationTargets.find((target) => target.key === selectedConversationKey) || conversationTargets[0] || null)
    : null;

  const recentSupportReply = chatMessages
    .slice()
    .reverse()
    .find((message) => isSupportRole(message?.senderRole));

  const recentSupportReplySeconds = recentSupportReply?.createdAt || 0;
  const supportRecentlyActive = recentSupportReplySeconds > 0 && ((Date.now() / 1000) - recentSupportReplySeconds) < 900;
  const supportAvailable = onlineAgents.length > 0 || supportRecentlyActive;

  useEffect(() => {
    if (!canManageTickets) {
      return;
    }

    if (conversationTargets.length === 0) {
      if (selectedConversationKey) {
        setSelectedConversationKey('');
      }
      return;
    }

    const exists = conversationTargets.some((target) => target.key === selectedConversationKey);
    if (!exists) {
      setSelectedConversationKey(conversationTargets[0].key);
    }
  }, [canManageTickets, conversationTargets, selectedConversationKey]);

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

  useEffect(() => {
    const isManager = isSupportRole(currentUser?.role);
    const chatRef = isManager || !currentUser?.uid
      ? ref(database, 'support_chat_messages')
      : databaseQuery(ref(database, 'support_chat_messages'), orderByChild('conversationOwnerUid'), equalTo(currentUser.uid));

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
  }, [currentUser?.uid, currentUser?.role]);

  const visibleChatMessages = useMemo(() => {
    if (!canManageTickets) {
      return chatMessages;
    }

    if (!selectedConversation) {
      return [];
    }

    const selectedUid = String(selectedConversation?.uid || '');
    const selectedEmail = String(selectedConversation?.email || '').toLowerCase();

    return chatMessages.filter((message) => {
      const ownerUid = String(message?.conversationOwnerUid || '');
      const ownerEmail = String(message?.conversationOwnerEmail || '').toLowerCase();
      if (selectedUid && ownerUid) {
        return ownerUid === selectedUid;
      }
      return selectedEmail && ownerEmail === selectedEmail;
    });
  }, [canManageTickets, chatMessages, selectedConversation]);

  useEffect(() => {
    const node = chatListRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [visibleChatMessages]);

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
      const conversationOwnerUid = canManageTickets
        ? String(selectedConversation?.uid || '')
        : normalizedCurrentUid;
      const conversationOwnerEmail = canManageTickets
        ? String(selectedConversation?.email || '').toLowerCase()
        : normalizedCurrentEmail;
      const activeTicketId = canManageTickets
        ? String(selectedConversation?.latestTicketId || '')
        : String(scopedTickets[0]?.id || '');

      if (!conversationOwnerUid && !conversationOwnerEmail) {
        setChatStatus('Select a requester first before sending a support reply.');
        setChatSending(false);
        return;
      }

      const chatRef = push(ref(database, 'support_chat_messages'));
      await set(chatRef, {
        id: chatRef.key,
        text,
        senderUid: currentUser?.uid || '',
        senderName: currentUser?.name || currentUser?.email || 'Support User',
        senderEmail: currentUser?.email || '',
        senderRole: currentUser?.role || 'User',
        conversationOwnerUid,
        conversationOwnerEmail,
        ticketId: activeTicketId,
        createdAt: Math.floor(Date.now() / 1000),
        _syncOrigin: 'web',
        updatedBy: 'web',
      });

      setChatInput('');

      const requesterIsSupportAgent = isSupportRole(currentUser?.role);
      const hasOpenTicket = scopedTickets.some((ticket) => {
        const ticketUid = String(ticket?.requesterUid || '');
        const ticketEmail = String(ticket?.requesterEmail || '').toLowerCase();
        const ticketStatus = String(ticket?.status || '').toLowerCase();
        const belongsToRequester = (ticketUid && normalizedCurrentUid && ticketUid === normalizedCurrentUid)
          || (ticketEmail && normalizedCurrentEmail && ticketEmail === normalizedCurrentEmail);
        return belongsToRequester && (ticketStatus === 'open' || ticketStatus === 'in progress');
      });

      if (!requesterIsSupportAgent) {
        const assistantReply = generateSupportAgentReply({
          message: text,
          supportAvailable,
          onlineAgentsCount: onlineAgents.length,
          hasOpenTicket,
          requesterIsSupportAgent,
        });

        const assistantRef = push(ref(database, 'support_chat_messages'));
        await set(assistantRef, {
          id: assistantRef.key,
          text: assistantReply.text,
          senderUid: currentUser?.uid || '',
          senderName: 'iPredict Support Assistant',
          senderEmail: 'support-bot@ipredict.local',
          senderRole: 'System',
          conversationOwnerUid,
          conversationOwnerEmail,
          ticketId: activeTicketId,
          systemPrompt: SUPPORT_AGENT_SYSTEM_PROMPT,
          createdAt: Math.floor(Date.now() / 1000),
          _syncOrigin: 'web',
          updatedBy: 'web',
        });

        if (assistantReply.autoCreateTicket && assistantAutoTicketsEnabled && typeof addSupportTicket === 'function') {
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
      } else {
        setChatStatus('Reply sent to requester conversation.');
      }
    } catch (error) {
      setChatStatus(error?.message || 'Unable to send message right now.');
    } finally {
      setChatSending(false);
    }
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
      setStatusMessage('Support ticket submitted successfully.');
    } catch (error) {
      setStatusMessage(error?.message || 'Failed to submit support ticket.');
    } finally {
      setSaving(false);
    }
  };

  const handleTicketStatusUpdate = async (ticketId, nextStatus) => {
    if (!canManageTickets) {
      setStatusMessage('Only Admin or Super Admin can update ticket status.');
      return;
    }

    try {
      await updateSupportTicketStatus(ticketId, { status: nextStatus });
      setStatusMessage(`Ticket ${ticketId} updated to ${nextStatus}.`);
    } catch (error) {
      setStatusMessage(error?.message || 'Unable to update ticket status right now.');
    }
  };

  const handleDeleteTicket = (ticketId) => {
    if (!canManageTickets) {
      setStatusMessage('Only Admin or Super Admin can delete tickets.');
      return;
    }
    // SECURITY FIX: Use React modal instead of window.confirm()
    setDeleteTarget(ticketId);
  };

  const handleConfirmDeleteTicket = async () => {
    if (!deleteTarget) { setDeleteTarget(null); return; }
    try {
      await removeSupportTicket(deleteTarget);
      setStatusMessage(`Ticket ${deleteTarget} deleted.`);
    } catch (error) {
      setStatusMessage(error?.message || 'Unable to delete ticket right now.');
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleAssignTicket = async (ticketId, agentId) => {
    if (!canManageTickets) {
      setStatusMessage('Only Admin or Super Admin can assign tickets.');
      return;
    }

    const selectedAgent = supportAgents.find((user) => user.id === agentId);
    try {
      await updateSupportTicketStatus(ticketId, {
        assignedAgentId: selectedAgent?.id || '',
        assignedAgentName: selectedAgent?.name || selectedAgent?.email || '',
        assignedTo: selectedAgent?.name || selectedAgent?.email || '',
      });
      setStatusMessage(selectedAgent ? `Ticket ${ticketId} assigned to ${selectedAgent.name || selectedAgent.email}.` : `Ticket ${ticketId} unassigned.`);
    } catch (error) {
      setStatusMessage(error?.message || 'Unable to assign ticket right now.');
    }
  };

  const openLiveChat = () => {
    chatSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    globalThis.setTimeout(() => {
      chatInputRef.current?.focus();
    }, 250);
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900">
      {deleteTarget && (
        <ConfirmActionModal
          title="Delete Ticket"
          message={`Delete ticket ${deleteTarget}? This cannot be undone.`}
          confirmLabel="Delete"
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDeleteTicket}
        />
      )}
      <div className="max-w-[1600px] mx-auto px-6 py-8 pb-32 space-y-8">
        
        {/* Logo & Header */}
        <div className="flex flex-col items-center mb-12">
          <div className="w-24 h-24 mb-6 flex items-center justify-center">
            <Shield className="w-16 h-16 text-blue-600" />
          </div>
          <h1 className="text-3xl font-bold text-slate-900 text-center mb-2">iPredict Support Center</h1>
          <p className="text-slate-500 text-center">Your trusted partner for predictive maintenance</p>
        </div>
        
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-3xl font-bold text-slate-900">Get Support</h2>
            <p className="text-slate-500 mt-1">Documentation, support resources, and contact options</p>
          </div>
          <button
            type="button"
            onClick={openLiveChat}
            className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-6 py-2.5 rounded-full flex items-center gap-2 transition-colors shadow-sm shadow-blue-200"
          >
            <MessageCircle className="w-5 h-5" /> Contact Support
          </button>
        </div>

        {/* Top Contact Channels */}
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
                {supportAvailable ? `Open Live Chat (${visibleChatMessages.length})` : 'Leave Message For Follow-up'}
              </button>
            )}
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
            icon={Shield} 
            title="Queue Health" 
            sub="Live support operations"
            action={<span className="text-sm font-medium text-blue-600">Open: {supportStats.open} • In Progress: {supportStats.inProgress} • Agents Online: {onlineAgents.length}</span>}
          />
        </div>

        <div ref={chatSectionRef} className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-xl font-bold text-slate-900">Live Support Chat</h3>
              <p className="text-slate-500 text-sm mt-1">Realtime team chat backed by Firebase.</p>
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

          {canManageTickets && (
            <div className="mb-4">
              <label className="block text-xs font-semibold text-slate-600 mb-2 uppercase tracking-wide">Replying To</label>
              <select
                value={selectedConversation?.key || ''}
                onChange={(event) => setSelectedConversationKey(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-blue-500"
              >
                {conversationTargets.length === 0 ? (
                  <option value="">No requester conversations yet</option>
                ) : (
                  conversationTargets.map((target) => (
                    <option key={target.key} value={target.key}>
                      {target.name}{target.latestTicketId ? ` • ${target.latestTicketId}` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          <div ref={chatListRef} className="h-72 overflow-y-auto border border-slate-200 rounded-xl bg-slate-50 p-4 space-y-3">
            {visibleChatMessages.length === 0 ? (
              <div className="text-sm text-slate-500 text-center py-10">No messages yet. Start the conversation.</div>
            ) : (
              visibleChatMessages.map((message) => {
                const mine = message.senderRole !== 'System' && (
                  (message.senderUid && message.senderUid === normalizedCurrentUid)
                  || ((message.senderEmail || '') === normalizedCurrentEmail)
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
              placeholder={canManageTickets ? 'Write a reply to selected requester...' : 'Write a message to support team...'}
              className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={chatSending || !chatInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              Send <ChevronRight className="w-4 h-4" />
            </button>
          </form>

          {!currentUser?.uid && (
            <div className="mt-3 rounded-lg border border-orange-200 bg-orange-50 px-4 py-2 text-xs text-orange-700">
              Sign in to send chat messages. You can still view existing conversation updates.
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm">
            <div className="mb-6">
              <h3 className="text-xl font-bold text-slate-900">Submit a Support Ticket</h3>
              <p className="text-slate-500 text-sm mt-1">Send an issue directly to the support queue</p>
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
                  placeholder="Brief summary of the problem"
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
                  placeholder="Describe the issue, steps to reproduce, and any error messages"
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

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="p-8 pb-4">
              <h3 className="text-xl font-bold text-slate-900">Recent Support Tickets</h3>
              <p className="text-slate-500 text-sm mt-1">Live tickets from the support queue</p>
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
                    {canManageTickets && <th className="px-8 py-4">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleTickets.length > 0 ? (
                    visibleTickets.map((ticket) => (
                      <TicketRow
                        key={ticket.firebaseKey || ticket.id}
                        ticket={ticket}
                        updated={getTimeAgo(ticket.updatedAt || ticket.createdAt)}
                        canManage={canManageTickets}
                        supportAgents={supportAgents}
                        getSlaTone={getTicketSlaTone}
                        onStatusChange={handleTicketStatusUpdate}
                        onAssign={handleAssignTicket}
                        onDelete={handleDeleteTicket}
                      />
                    ))
                  ) : (
                    <tr>
                      <td colSpan={canManageTickets ? 8 : 7} className="px-8 py-12 text-center text-slate-500">
                        No support tickets yet. Submit the first request above.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="bg-white rounded-2xl border border-slate-200 p-8">
            <div className="mb-6">
              <h3 className="text-xl font-bold text-slate-900">Support Queue Overview</h3>
              <p className="text-slate-500 text-sm mt-1">Realtime status derived from your current support tickets.</p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <QueueStatCard label="Total Tickets" value={supportStats.total} tone="blue" />
              <QueueStatCard label="Open" value={supportStats.open} tone="orange" />
              <QueueStatCard label="In Progress" value={supportStats.inProgress} tone="amber" />
              <QueueStatCard label="Resolved" value={supportStats.resolved} tone="green" />
            </div>

            <div className="mt-5 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              High priority tickets awaiting action: <span className="font-semibold">{supportStats.highPriority}</span>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-8">
            <div className="mb-6">
              <h3 className="text-xl font-bold text-slate-900">Recent Ticket Activity</h3>
              <p className="text-slate-500 text-sm mt-1">Latest updates from your live support queue.</p>
            </div>

            <div className="space-y-3">
              {recentTicketActivity.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
                  No ticket activity yet.
                </div>
              ) : (
                recentTicketActivity.map((ticket) => (
                  <div key={ticket.firebaseKey || ticket.id} className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{ticket.subject}</div>
                        <div className="text-xs text-slate-500 mt-1">{ticket.requesterName || ticket.requesterEmail || 'Unknown requester'}</div>
                      </div>
                      <span className="text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-full px-2.5 py-1">
                        {ticket.status}
                      </span>
                    </div>
                    <div className="mt-2 text-xs text-slate-500 flex items-center gap-2">
                      <Clock className="w-3 h-3" /> {getTimeAgo(ticket.updatedAt || ticket.createdAt)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

      </div>

      <button
        type="button"
        onClick={openLiveChat}
        className="fixed bottom-6 right-6 z-40 inline-flex items-center gap-2 rounded-full bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-300 hover:bg-blue-700"
        aria-label="Open live chat"
      >
        <MessageCircle className="w-4 h-4" />
        Live Chat
      </button>
    </div>
  )
}

// --- Helper Components ---

function ContactCard({ icon: IconComponent, title, sub, action }) {
  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col h-full">
      <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center mb-4 text-blue-600">
        {React.createElement(IconComponent, { className: "w-5 h-5" })}
      </div>
      <h4 className="font-semibold text-slate-900 mb-1">{title}</h4>
      <p className="text-xs text-slate-500 mb-4">{sub}</p>
      <div className="mt-auto pt-2">{action}</div>
    </div>
  )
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

function TicketRow({ ticket, updated, canManage = false, supportAgents = [], getSlaTone, onStatusChange, onAssign, onDelete }) {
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
  const assignee = ticket?.assignedAgentName || ticket?.assignedTo || 'Unassigned';
  const slaMeta = getSlaTone?.(ticket) || { label: 'No SLA', tone: 'bg-slate-50 text-slate-600 border-slate-200' };

  return (
    <tr className="hover:bg-slate-50 transition-colors">
      <td className="px-8 py-4 text-sm font-medium text-slate-900">{id}</td>
      <td className="px-8 py-4 text-sm text-slate-600">{subject}</td>
      <td className="px-8 py-4">
        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-medium border ${priorityStyles[priority]}`}>
          {priority}
        </span>
      </td>
      <td className="px-8 py-4">
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${statusStyles[status]}`}>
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
      {canManage && (
        <td className="px-8 py-4">
          <div className="flex items-center gap-2">
            <select
              value={ticket?.assignedAgentId || ''}
              onChange={(event) => onAssign?.(id, event.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="">Unassigned</option>
              {supportAgents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name || agent.email}
                </option>
              ))}
            </select>
            <select
              value={status || 'Open'}
              onChange={(event) => onStatusChange?.(id, event.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="Open">Open</option>
              <option value="In Progress">In Progress</option>
              <option value="Resolved">Resolved</option>
            </select>
            <button
              onClick={() => onDelete?.(id)}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
          </div>
        </td>
      )}
    </tr>
  )
}

// SECURITY FIX: React modal replaces window.confirm() — cannot be suppressed by browser extensions.
function ConfirmActionModal({ title, message, confirmLabel = 'Confirm', onCancel, onConfirm }) {
  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5 text-red-600" />
          </div>
          <h3 className="text-lg font-bold text-slate-900">{title}</h3>
        </div>
        <p className="text-slate-600 text-sm mb-6">{message}</p>
        <div className="flex gap-3 justify-end">
          <button
            onClick={onCancel}
            className="px-5 py-2.5 border border-slate-200 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="px-5 py-2.5 rounded-xl text-sm font-medium text-white bg-red-600 hover:bg-red-700"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default Support;