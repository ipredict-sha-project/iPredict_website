import React, { useState } from 'react';
import { useData } from '../../context/DataContext';
import { FileText, Download, Filter, Search, Calendar, ChevronDown, CheckCircle } from 'lucide-react';
import jsPDF from 'jspdf';
import { hasReportEmailConfig, getReportEmailConfigIssue } from '../../utils/emailService';

const REPORTS_PER_PAGE = 10;
const getNowMs = () => new Date().getTime();
const getStartOfTodayMs = () => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today.getTime();
};
const buildReportFileName = (ext) => {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return `ipredict-report-${stamp}.${ext}`;
};

const buildPaginationItems = (currentPage, totalPages) => {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const pageSet = new Set([
    1,
    totalPages,
    currentPage - 2,
    currentPage - 1,
    currentPage,
    currentPage + 1,
    currentPage + 2,
  ]);

  const sortedPages = Array.from(pageSet)
    .filter((page) => page >= 1 && page <= totalPages)
    .sort((a, b) => a - b);

  const items = [];
  let previousPage = 0;

  sortedPages.forEach((page) => {
    if (previousPage && page - previousPage > 1) {
      if (page - previousPage === 2) {
        items.push(previousPage + 1);
      } else {
        items.push(`ellipsis-${previousPage}-${page}`);
      }
    }

    items.push(page);
    previousPage = page;
  });

  return items;
};

function Reports() {
  const {
    alerts = [],
    supportTickets = [],
    activities = [],
    reportSchedules = [],
    addReportSchedule,
    updateReportSchedule,
    runReportScheduleNow,
    removeReportSchedule,
  } = useData();
  const [exporting, setExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('All Types');
  const [filterPeriod, setFilterPeriod] = useState('All Time');
  const [showTypeFilter, setShowTypeFilter] = useState(false);
  const [showPeriodFilter, setShowPeriodFilter] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [scheduleNotice, setScheduleNotice] = useState({ type: '', message: '' });
  const [scheduleForm, setScheduleForm] = useState({
    name: '',
    frequency: 'Weekly',
    format: 'PDF',
    recipients: '',
  });
  const emailConfigReady = hasReportEmailConfig();
  const reportEmailConfigIssue = getReportEmailConfigIssue();

  const toMillis = (value) => {
    if (!value) return 0;
    const numeric = Number(value);
    if (Number.isNaN(numeric)) return 0;
    return numeric > 1e12 ? numeric : numeric * 1000;
  };

  const formatDateTime = (value) => {
    const ms = toMillis(value);
    return ms ? new Date(ms).toLocaleString() : 'Unknown';
  };

  const createSchedule = async () => {
    if (!scheduleForm.name.trim()) return;

    try {
      const result = await addReportSchedule({
        name: scheduleForm.name,
        frequency: scheduleForm.frequency,
        format: scheduleForm.format,
        recipients: scheduleForm.recipients,
        enabled: true,
      });

      setScheduleForm({ name: '', frequency: 'Weekly', format: 'PDF', recipients: '' });

      if (result?.immediateRun?.attempted > 0) {
        setScheduleNotice({
          type: 'success',
          message: `Schedule created and first report sent now to ${result.immediateRun.delivered}/${result.immediateRun.attempted} recipients.`,
        });
      } else {
        setScheduleNotice({
          type: 'success',
          message: 'Schedule created successfully.',
        });
      }
    } catch (error) {
      setScheduleNotice({
        type: 'error',
        message: error?.message || 'Unable to create schedule right now.',
      });
    }

    setTimeout(() => setScheduleNotice({ type: '', message: '' }), 8000);
  };

  const reportData = [
    ...alerts.map((item) => ({
      id: item.id || item.firebaseKey,
      triggeredAt: item.triggeredAt || item.createdAt,
      sortTime: toMillis(item.createdAt || item.triggeredAt),
      severity: item.severity || 'Info',
      deviceName: item.deviceName || item.device || 'System',
      status: item.status || 'Active',
      kind: 'Alert',
      source: item.deviceName || item.device || 'System',
    })),
    ...supportTickets.map((item) => ({
      id: item.id,
      triggeredAt: item.createdAt,
      sortTime: toMillis(item.createdAt),
      severity: item.priority === 'High' ? 'Critical' : item.priority === 'Medium' ? 'Warning' : 'Info',
      deviceName: item.category || 'Support',
      status: item.status || 'Open',
      kind: 'Support',
      source: item.requesterName || 'Support Queue',
    })),
    ...activities.map((item) => ({
      id: item.id,
      triggeredAt: item.timestamp,
      sortTime: toMillis(item.timestamp),
      severity: String(item.status || '').toLowerCase() === 'failed' ? 'Critical' : 'Info',
      deviceName: item.type || 'Activity',
      status: String(item.status || 'success').toLowerCase() === 'failed' ? 'Failed' : 'Success',
      kind: 'Activity',
      source: item.user || 'System',
    })),
  ].sort((a, b) => (b.sortTime || 0) - (a.sortTime || 0));

  // Filter report data based on search and filters
  const filteredReportData = reportData.filter((item) => {
    const q = searchQuery.toLowerCase();
    const matchSearch =
      q === '' ||
      item.id?.toLowerCase().includes(q) ||
      item.deviceName?.toLowerCase().includes(q) ||
      item.severity?.toLowerCase().includes(q) ||
      item.status?.toLowerCase().includes(q);

    const matchType =
      filterType === 'All Types' || item.severity === filterType;

    const periodMs = item.sortTime || 0;
    const now = getNowMs();
    const matchPeriod =
      filterPeriod === 'All Time' ||
      (filterPeriod === 'Today' && periodMs >= getStartOfTodayMs()) ||
      (filterPeriod === 'This Week' && periodMs >= (now - 7 * 24 * 60 * 60 * 1000)) ||
      (filterPeriod === 'This Month' && periodMs >= (now - 30 * 24 * 60 * 60 * 1000));

    return matchSearch && matchType && matchPeriod;
  });

  const totalPages = Math.max(1, Math.ceil(filteredReportData.length / REPORTS_PER_PAGE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginationItems = buildPaginationItems(safeCurrentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * REPORTS_PER_PAGE;
  const paginatedReportData = filteredReportData.slice(startIndex, startIndex + REPORTS_PER_PAGE);

  const eventLabel = (item) => {
    if (item.kind === 'Support') return `Support Ticket - ${item.severity}`;
    if (item.kind === 'Activity') return `Activity - ${item.deviceName}`;
    return `System Alert - ${item.severity || 'Info'}`;
  };

  const downloadBlob = (blob, fileName) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportCsv = () => {
    const header = ['ID', 'Date/Time', 'Event Type', 'Source', 'Status'];
    const rows = filteredReportData.map((item) => [
      item.id || '',
      formatDateTime(item.triggeredAt),
      eventLabel(item),
      item.source || item.deviceName || '',
      item.status || '',
    ]);

    const csvContent = [header, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const csvWithBom = `\uFEFF${csvContent}`;
    const blob = new Blob([csvWithBom], { type: 'text/csv;charset=utf-8;' });
    downloadBlob(blob, buildReportFileName('csv'));
  };

  const exportPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

    doc.setFontSize(16);
    doc.text('iPredict System Report', 40, 40);

    doc.setFontSize(10);
    doc.text(`Generated: ${new Date().toLocaleString()}`, 40, 60);

    const startY = 90;
    const lineHeight = 18;
    doc.setFontSize(11);
    doc.text('ID', 40, startY);
    doc.text('Date/Time', 170, startY);
    doc.text('Event Type', 330, startY);
    doc.text('Source', 520, startY);
    doc.text('Status', 680, startY);

    let y = startY + 20;
    filteredReportData.slice(0, 25).forEach((item) => {
      doc.text(String(item.id || ''), 40, y);
      doc.text(String(formatDateTime(item.triggeredAt)).slice(0, 24), 170, y);
      doc.text(String(eventLabel(item)).slice(0, 28), 330, y);
      doc.text(String(item.source || item.deviceName || '').slice(0, 24), 520, y);
      doc.text(String(item.status || ''), 680, y);
      y += lineHeight;
    });

    if (filteredReportData.length > 25) {
      doc.setFontSize(9);
      doc.text(`+ ${filteredReportData.length - 25} more records (export CSV for full dataset).`, 40, y + 10);
    }

    doc.save(buildReportFileName('pdf'));
  };

  const handleExport = async (format) => {
    setExporting(true);
    setExportSuccess(false);
    try {
      if (format === 'csv') exportCsv();
      else exportPdf();
      setExporting(false);
      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 3000);
    } catch {
      setExporting(false);
    }
  };

  const handleRunSchedule = async (schedule) => {
    try {
      const result = await runReportScheduleNow(schedule.id || schedule.firebaseKey);
      setScheduleNotice({
        type: 'success',
        message: `Report sent successfully to ${result?.delivered || 0}/${result?.attempted || 0} recipients.`,
      });
    } catch (error) {
      setScheduleNotice({
        type: 'error',
        message: error?.message || 'Unable to run this schedule right now.',
      });
    }

    setTimeout(() => setScheduleNotice({ type: '', message: '' }), 8000);
  };

  const severityColor = (status) => {
    if (status === 'Resolved') return 'bg-emerald-100 text-emerald-700';
    if (status === 'Acknowledged') return 'bg-blue-100 text-blue-700';
    return 'bg-slate-100 text-slate-700';
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 pb-32">
      <main className="max-w-[1600px] mx-auto px-6 py-8">
        <div className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl font-bold text-slate-900">Reports generator</h2>
            <p className="text-slate-500 mt-2">Generate, view, and export system performance data</p>
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => handleExport('csv')}
              disabled={exporting}
              className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 disabled:opacity-50"
            >
              <Download className="w-4 h-4" /> Export CSV
            </button>
            <button
              onClick={() => handleExport('pdf')}
              disabled={exporting}
              className="px-4 py-2 bg-blue-600 border border-transparent rounded-lg text-sm font-medium text-white hover:bg-blue-700 flex items-center gap-2 shadow-sm shadow-blue-200 disabled:opacity-50 transition-all"
            >
              <FileText className="w-4 h-4" /> Generate PDF
            </button>
          </div>
        </div>

        {exportSuccess && (
          <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-3 text-emerald-800 transition-all">
            <CheckCircle className="w-5 h-5 text-emerald-600" />
            <span className="text-sm font-medium">Report generated and downloaded successfully.</span>
          </div>
        )}

        {/* Filters */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap gap-4 mb-6">
          <div className="flex bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex-grow max-w-md items-center">
            <Search className="w-4 h-4 text-slate-400 mr-2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search by ID, device, severity, or status..."
              className="bg-transparent border-none outline-none text-sm w-full"
            />
          </div>

          <div className="flex gap-2 ml-auto">
            {/* Period Filter */}
            <div className="relative">
              <button
                onClick={() => { setShowPeriodFilter(!showPeriodFilter); setShowTypeFilter(false); }}
                className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-600 hover:bg-slate-50"
              >
                <Calendar className="w-4 h-4" /> {filterPeriod} <ChevronDown className="w-3 h-3" />
              </button>
              {showPeriodFilter && (
                <div className="absolute top-11 right-0 w-40 bg-white border border-slate-200 rounded-lg shadow-lg z-10">
                  {['All Time', 'Today', 'This Week', 'This Month'].map((p) => (
                    <button key={p} onClick={() => { setFilterPeriod(p); setCurrentPage(1); setShowPeriodFilter(false); }}
                      className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 border-b border-slate-100 last:border-b-0">
                      {p}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Type Filter */}
            <div className="relative">
              <button
                onClick={() => { setShowTypeFilter(!showTypeFilter); setShowPeriodFilter(false); }}
                className="flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-lg text-sm text-slate-600 hover:bg-slate-50"
              >
                <Filter className="w-4 h-4" /> {filterType} <ChevronDown className="w-3 h-3" />
              </button>
              {showTypeFilter && (
                <div className="absolute top-11 right-0 w-40 bg-white border border-slate-200 rounded-lg shadow-lg z-10">
                  {['All Types', 'Critical', 'Warning', 'Info'].map((t) => (
                    <button key={t} onClick={() => { setFilterType(t); setCurrentPage(1); setShowTypeFilter(false); }}
                      className="w-full text-left px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 border-b border-slate-100 last:border-b-0">
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {(searchQuery || filterType !== 'All Types' || filterPeriod !== 'All Time') && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setFilterType('All Types');
                  setFilterPeriod('All Time');
                  setCurrentPage(1);
                }}
                className="px-3 py-2 text-sm text-red-500 hover:bg-red-50 rounded-lg font-medium"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 mb-6">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="text-lg font-semibold text-slate-900">Scheduled Reports</h3>
              <p className="text-sm text-slate-500 mt-1">Configure recurring report jobs and execute them manually when needed.</p>
            </div>
            <span className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${emailConfigReady ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-orange-50 text-orange-700 border-orange-200'}`}>
              {emailConfigReady ? 'Email service configured' : 'Email service not configured'}
            </span>
          </div>

          {!emailConfigReady && reportEmailConfigIssue && (
            <div className="mb-4 rounded-lg border border-orange-200 bg-orange-50 px-4 py-2 text-sm text-orange-700">
              {reportEmailConfigIssue}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
            <input
              value={scheduleForm.name}
              onChange={(e) => setScheduleForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Schedule name"
              className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm bg-white text-slate-900 placeholder:text-slate-400"
            />

            <select
              value={scheduleForm.frequency}
              onChange={(e) => setScheduleForm((prev) => ({ ...prev, frequency: e.target.value }))}
              className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm bg-white text-slate-900"
            >
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
            </select>

            <select
              value={scheduleForm.format}
              onChange={(e) => setScheduleForm((prev) => ({ ...prev, format: e.target.value }))}
              className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm bg-white text-slate-900"
            >
              <option value="PDF">PDF</option>
              <option value="CSV">CSV</option>
            </select>

            <input
              value={scheduleForm.recipients}
              onChange={(e) => setScheduleForm((prev) => ({ ...prev, recipients: e.target.value }))}
              placeholder="Recipients (comma separated emails)"
              className="border border-slate-200 rounded-lg px-3 py-2.5 text-sm bg-white text-slate-900 placeholder:text-slate-400"
            />
          </div>

          <div className="flex justify-end mb-4">
            <button
              onClick={createSchedule}
              disabled={!scheduleForm.name.trim()}
              className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              Add Schedule
            </button>
          </div>

          {scheduleNotice.message && (
            <div
              className={`mb-4 rounded-lg border px-4 py-2 text-sm ${scheduleNotice.type === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                }`}
            >
              {scheduleNotice.message}
            </div>
          )}

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium uppercase tracking-wider text-xs">Name</th>
                  <th className="px-4 py-3 font-medium uppercase tracking-wider text-xs">Frequency</th>
                  <th className="px-4 py-3 font-medium uppercase tracking-wider text-xs">Format</th>
                  <th className="px-4 py-3 font-medium uppercase tracking-wider text-xs">Next Run</th>
                  <th className="px-4 py-3 font-medium uppercase tracking-wider text-xs">Recipients</th>
                  <th className="px-4 py-3 font-medium uppercase tracking-wider text-xs">Status</th>
                  <th className="px-4 py-3 font-medium uppercase tracking-wider text-xs">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportSchedules.map((schedule) => (
                  <tr key={schedule.firebaseKey || schedule.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 font-medium text-slate-900">{schedule.name}</td>
                    <td className="px-4 py-3 text-slate-600">{schedule.frequency}</td>
                    <td className="px-4 py-3 text-slate-600">{schedule.format}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDateTime(schedule.nextRunAt)}</td>
                    <td className="px-4 py-3 text-slate-600">{(schedule.recipients || []).join(', ') || 'No recipients'}</td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => updateReportSchedule(schedule.id || schedule.firebaseKey, { enabled: !schedule.enabled })}
                        className={`px-2 py-1 rounded-full text-xs font-medium ${schedule.enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}
                      >
                        {schedule.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleRunSchedule(schedule)}
                          className="px-2.5 py-1.5 text-xs border border-blue-200 text-blue-700 rounded-lg hover:bg-blue-50"
                        >
                          Run Now
                        </button>
                        <button
                          onClick={() => removeReportSchedule(schedule.id || schedule.firebaseKey)}
                          className="px-2.5 py-1.5 text-xs border border-red-200 text-red-700 rounded-lg hover:bg-red-50"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {reportSchedules.length === 0 && (
                  <tr>
                    <td colSpan="7" className="px-4 py-6 text-center text-slate-500">
                      No report schedules configured yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Data Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-6 py-4 font-medium uppercase tracking-wider text-xs">ID</th>
                  <th className="px-6 py-4 font-medium uppercase tracking-wider text-xs">Date/Time</th>
                  <th className="px-6 py-4 font-medium uppercase tracking-wider text-xs">Event Type</th>
                  <th className="px-6 py-4 font-medium uppercase tracking-wider text-xs">Source</th>
                  <th className="px-6 py-4 font-medium uppercase tracking-wider text-xs">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedReportData.map((item) => (
                  <tr key={item.firebaseKey || item.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-6 py-4 font-medium text-slate-900">{item.id}</td>
                    <td className="px-6 py-4 text-slate-500">{formatDateTime(item.triggeredAt)}</td>
                    <td className="px-6 py-4 text-slate-700">{eventLabel(item)}</td>
                    <td className="px-6 py-4 text-slate-500">{item.source || item.deviceName}</td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${severityColor(item.status)}`}>
                        {item.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {filteredReportData.length === 0 && (
                  <tr>
                    <td colSpan="5" className="px-6 py-12 text-center text-slate-500">
                      {searchQuery || filterType !== 'All Types' ? 'No results match your search' : 'No data available for the selected period'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-between">
            <div className="text-sm text-slate-500">
              Showing <span className="font-medium text-slate-900">{filteredReportData.length === 0 ? 0 : startIndex + 1}</span>
              -
              <span className="font-medium text-slate-900">{Math.min(startIndex + REPORTS_PER_PAGE, filteredReportData.length)}</span> of{' '}
              <span className="font-medium text-slate-900">{filteredReportData.length}</span> entries
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, Math.min(totalPages, p) - 1))}
                className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                disabled={safeCurrentPage === 1}
              >
                Previous
              </button>
              {totalPages > 1 && paginationItems.map((item) => {
                if (typeof item === 'string') {
                  return (
                    <span
                      key={item}
                      className="px-2 py-2 text-sm text-slate-400 select-none"
                    >
                      ...
                    </span>
                  );
                }

                return (
                  <button
                    key={item}
                    onClick={() => setCurrentPage(item)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium ${safeCurrentPage === item ? 'bg-blue-600 text-white shadow-sm shadow-blue-200' : 'border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                  >
                    {item}
                  </button>
                );
              })}
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, Math.min(totalPages, p) + 1))}
                className="px-4 py-2 border border-slate-200 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                disabled={safeCurrentPage === totalPages}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export default Reports;
