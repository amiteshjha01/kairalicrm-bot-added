import React, { useMemo } from 'react';
import { ArrowUpDown, ArrowUp, ArrowDown, Play, FileText, Download, CheckSquare, Square } from 'lucide-react';
import { BillingRow } from '../../types/billing';
import { StatusBadge } from './StatusBadge';

interface BillingTableProps {
  data: BillingRow[];
  selectedTaskIds: string[];
  setSelectedTaskIds: React.Dispatch<React.SetStateAction<string[]>>;
  sortField: string;
  sortDirection: 'asc' | 'desc';
  setSortField: (field: string) => void;
  setSortDirection: (dir: 'asc' | 'desc') => void;
  onPlayRecording: (row: BillingRow) => void;
  onViewTranscript: (row: BillingRow) => void;
  onUpdateStatus: (taskId: string, newStatus: BillingRow['auditStatus']) => void;
  onBulkUpdateStatus: (newStatus: BillingRow['auditStatus']) => void;
}

export const BillingTable: React.FC<BillingTableProps> = ({
  data,
  selectedTaskIds,
  setSelectedTaskIds,
  sortField,
  sortDirection,
  setSortField,
  setSortDirection,
  onPlayRecording,
  onViewTranscript,
  onUpdateStatus,
  onBulkUpdateStatus,
}) => {

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const isAllSelected = useMemo(() => {
    return data.length > 0 && data.every(row => selectedTaskIds.includes(row.taskId));
  }, [data, selectedTaskIds]);

  const handleSelectAll = () => {
    if (isAllSelected) {
      setSelectedTaskIds(prev => prev.filter(id => !data.some(row => row.taskId === id)));
    } else {
      setSelectedTaskIds(prev => {
        const newSelection = [...prev];
        data.forEach(row => {
          if (!newSelection.includes(row.taskId)) {
            newSelection.push(row.taskId);
          }
        });
        return newSelection;
      });
    }
  };

  const handleSelectRow = (taskId: string) => {
    setSelectedTaskIds(prev =>
      prev.includes(taskId) ? prev.filter(id => id !== taskId) : [...prev, taskId]
    );
  };

  // CSV Exporter
  const handleExportCSV = (rowsToExport: BillingRow[]) => {
    if (rowsToExport.length === 0) return;
    const headers = [
      'Task ID', 'Number', 'Destination Number', 'Call Start Time', 'Problem',
      'Category', 'Unpod Remarks', 'Call Connected Time', 'Call End Time',
      'Duration With Ringing', 'Duration Without Ringing', 'Duration Minutes',
      'Remarks', 'Time Duration in Second', 'Auditor Name', 'Time Gap',
      'Recording URL', 'Transcript', 'Actual Audio Duration', 'File Size',
      'Duration Mismatch', 'AI Category', 'AI Remarks', 'AI Confidence', 'Audit Status'
    ];

    const csvContent = [
      headers.join(','),
      ...rowsToExport.map(r => [
        `"${r.taskId}"`,
        `"${r.number}"`,
        `"${r.destinationNumber}"`,
        `"${r.callStartTime}"`,
        `"${r.problem.replace(/"/g, '""')}"`,
        `"${r.category}"`,
        `"${r.unpodRemarks.replace(/"/g, '""')}"`,
        `"${r.callConnectedTime}"`,
        `"${r.callEndTime}"`,
        r.durationWithRinging,
        r.durationWithoutRinging,
        r.durationMinutes,
        `"${r.remarks.replace(/"/g, '""')}"`,
        r.timeDurationInSecond,
        `"${r.auditorName}"`,
        r.timeGap,
        `"${r.recordingUrl}"`,
        `"${r.transcript.replace(/"/g, '""').substring(0, 100)}..."`, // truncate for csv size
        r.actualAudioDuration,
        r.fileSize,
        `"${r.durationMismatch}"`,
        `"${r.aiCategory}"`,
        `"${r.aiRemarks.replace(/"/g, '""')}"`,
        r.aiConfidence,
        `"${r.auditStatus}"`
      ].join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `billing_audit_export_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getAuditStatusColorSelect = (status: BillingRow['auditStatus']) => {
    switch (status) {
      case 'Approved': return 'bg-emerald-50 text-emerald-700 border-emerald-250';
      case 'Pending': return 'bg-amber-55 text-amber-800 border-amber-300';
      case 'Reviewed': return 'bg-blue-50 text-blue-700 border-blue-250';
      case 'Flagged': return 'bg-rose-50 text-rose-700 border-rose-250';
      default: return 'bg-slate-50 text-slate-700 border-slate-200';
    }
  };

  const renderSortIcon = (field: string) => {
    if (sortField !== field) return <ArrowUpDown className="w-3 h-3 text-white/50" />;
    return sortDirection === 'asc'
      ? <ArrowUp className="w-3 h-3 text-white" />
      : <ArrowDown className="w-3 h-3 text-white" />;
  };

  return (
    <div className="bg-white rounded-xl border-2 border-slate-200 shadow-xl overflow-hidden mb-6 relative">
      {/* Header operations bar */}
      <div className="px-4 sm:px-5 py-3 bg-gradient-to-r from-teal-50 via-cyan-50 to-blue-50 border-b border-slate-200 rounded-t-xl shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center shadow-sm">
            <FileText className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-semibold text-slate-855 leading-tight">CDR & Audit Ledger</h3>
            <p className="text-[11px] text-slate-500">Total {data.length} records matching current filter criteria</p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleExportCSV(data)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 transition-colors shadow-sm cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            onClick={() => handleExportCSV(data)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 transition-colors shadow-sm cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
        </div>
      </div>

      {/* Floating Selected Rows Action Bar */}
      {selectedTaskIds.length > 0 && (
        <div className="bg-blue-50 border-y border-blue-150 px-5 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-4 animate-fade-in">
          <div className="flex items-center gap-2 text-xs font-bold text-blue-800 uppercase tracking-wide">
            <CheckSquare className="w-4 h-4" />
            {selectedTaskIds.length} Rows Selected for Bulk Action
          </div>

          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-600">Update Audit Status:</span>
            <div className="flex items-center gap-1.5">
              {(['Pending', 'Reviewed', 'Approved', 'Flagged'] as const).map((status) => (
                <button
                  key={status}
                  onClick={() => onBulkUpdateStatus(status)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold shadow-sm transition-all border cursor-pointer ${
                    status === 'Approved' ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700' :
                    status === 'Pending' ? 'bg-amber-500 hover:bg-amber-600 text-white border-amber-600' :
                    status === 'Reviewed' ? 'bg-blue-600 hover:bg-blue-700 text-white border-blue-700' :
                    'bg-rose-600 hover:bg-rose-700 text-white border-rose-700'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>

            <span className="text-slate-300">|</span>

            <button
              onClick={() => handleExportCSV(data.filter(r => selectedTaskIds.includes(r.taskId)))}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-blue-200 text-xs font-bold text-blue-800 hover:bg-blue-100 transition-colors shadow-sm cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Selected
            </button>

            <button
              onClick={() => setSelectedTaskIds([])}
              className="text-xs text-slate-500 hover:text-slate-800 font-semibold"
            >
              Deselect All
            </button>
          </div>
        </div>
      )}

      {/* Main Horizontally Scrollable Table */}
      <div className="overflow-x-auto w-full">
        <table className="min-w-full divide-y divide-slate-200 table-fixed">
          {/* Header */}
          <thead
            className="sticky top-0 z-10 border-b-2 border-slate-400 shadow"
            style={{ backgroundColor: "#1e3a5f" }}
          >
            <tr className="border-b-2 border-slate-400">
              {/* Table Headers */}
              {[
                { label: 'Task ID', key: 'taskId' },
                { label: 'Number', key: 'number' },
                { label: 'Destination Number', key: 'destinationNumber' },
                { label: 'Call Start Time', key: 'callStartTime' },
                { label: 'Problem', key: 'problem' },
                { label: 'Category', key: 'category' },
                { label: 'Unpod Remarks', key: 'unpodRemarks' },
                { label: 'Call Connected Time', key: 'callConnectedTime' },
                { label: 'Call End Time', key: 'callEndTime' },
                { label: 'Duration (s) With Ring', key: 'durationWithRinging' },
                { label: 'Duration (s) Without Ring', key: 'durationWithoutRinging' },
                { label: 'Duration (m)', key: 'durationMinutes' },
                { label: 'Remarks', key: 'remarks' },
                { label: 'Time Duration (s)', key: 'timeDurationInSecond' },
                { label: 'Auditor Name', key: 'auditorName' },
                { label: 'Time Gap (s)', key: 'timeGap' },
                { label: 'Recording URL', key: 'recordingUrl' },
                { label: 'Transcript', key: 'transcript' },
                { label: 'Actual Audio Dur (s)', key: 'actualAudioDuration' },
                { label: 'File Size (KB)', key: 'fileSize' },
                { label: 'Duration Mismatch', key: 'durationMismatch' },
                { label: 'AI Category', key: 'aiCategory' },
                { label: 'AI Remarks', key: 'aiRemarks' },
                { label: 'AI Confidence', key: 'aiConfidence' },
                { label: 'Audit Status', key: 'auditStatus' }
              ].map((header) => {
                let stickyClass = '';
                let stickyStyle = {};

                if (header.key === 'taskId') {
                  stickyClass = 'sticky left-0 z-30';
                  stickyStyle = { left: '0px', width: '150px', minWidth: '150px' };
                } else if (header.key === 'number') {
                  stickyClass = 'sticky left-[150px] z-30';
                  stickyStyle = { left: '150px', width: '150px', minWidth: '150px' };
                } else if (header.key === 'destinationNumber') {
                  stickyClass = 'sticky left-[300px] z-30 shadow-[4px_0_8px_-4px_rgba(0,0,0,0.15)]';
                  stickyStyle = { left: '300px', width: '150px', minWidth: '150px' };
                } else {
                  stickyStyle = { minWidth: header.key === 'problem' || header.key === 'aiRemarks' || header.key === 'transcript' ? '250px' : '150px' };
                }

                return (
                  <th
                    key={header.key}
                    scope="col"
                    className={`cursor-pointer px-4 py-3.5 text-center text-[11px] font-bold text-white uppercase tracking-wider hover:bg-white/10 transition-all duration-200 border-r border-slate-400 whitespace-nowrap ${stickyClass}`}
                    style={{
                      backgroundColor: "#1e3a5f",
                      ...stickyStyle
                    }}
                    onClick={() => handleSort(header.key)}
                  >
                    <div className="flex items-center justify-center gap-1.5">
                      {header.label}
                      {renderSortIcon(header.key)}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          {/* Body */}
          <tbody className="divide-y divide-slate-100 bg-white">
            {data.length === 0 ? (
              <tr>
                <td colSpan={25} className="p-8 text-center text-sm text-slate-450 italic border-r border-slate-100">
                  No billing records match the current filter selection.
                </td>
              </tr>
            ) : (
              data.map((row, idx) => {
                const isSelected = selectedTaskIds.includes(row.taskId);
                return (
                  <tr
                    key={row.taskId}
                    className={`hover:bg-blue-50/45 transition-colors border-b border-slate-200 ${
                      idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/30'
                    } ${isSelected ? 'bg-blue-50/70' : ''}`}
                  >
                    {/* Columns */}
                    <td
                      className={`p-3 text-sm font-semibold text-slate-850 font-mono border-r border-slate-200 sticky left-0 z-10 ${
                        isSelected ? 'bg-blue-100' : idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'
                      }`}
                      style={{ left: 0, width: '150px', minWidth: '150px' }}
                    >
                      {row.taskId}
                    </td>
                    <td
                      className={`p-3 text-sm text-slate-700 border-r border-slate-200 sticky left-[150px] z-10 ${
                        isSelected ? 'bg-blue-100' : idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'
                      }`}
                      style={{ left: '150px', width: '150px', minWidth: '150px' }}
                    >
                      {row.number}
                    </td>
                    <td
                      className={`p-3 text-sm text-slate-700 border-r border-slate-200 sticky left-[300px] z-10 shadow-[4px_0_8px_-4px_rgba(0,0,0,0.15)] ${
                        isSelected ? 'bg-blue-100' : idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'
                      }`}
                      style={{ left: '300px', width: '150px', minWidth: '150px' }}
                    >
                      {row.destinationNumber}
                    </td>
                    <td className="p-3 text-xs text-slate-600 font-mono whitespace-nowrap border-r border-slate-100">
                      <div className="font-semibold text-slate-900">{row.callStartTime.split(' ')[0]}</div>
                      <div className="text-xs text-slate-500">{row.callStartTime.split(' ')[1]}</div>
                    </td>
                    <td className="p-3 text-xs text-slate-750 truncate max-w-[250px] border-r border-slate-100" title={row.problem}>{row.problem}</td>
                    <td className="p-3 text-xs text-slate-600 whitespace-nowrap border-r border-slate-100">{row.category}</td>
                    <td className="p-3 text-xs text-slate-755 truncate max-w-[250px] border-r border-slate-100" title={row.unpodRemarks}>{row.unpodRemarks}</td>
                    <td className="p-3 text-xs text-slate-600 font-mono whitespace-nowrap border-r border-slate-100">{row.callConnectedTime}</td>
                    <td className="p-3 text-xs text-slate-600 font-mono whitespace-nowrap border-r border-slate-100">{row.callEndTime}</td>
                    <td className="p-3 text-sm text-slate-700 text-right border-r border-slate-100">{row.durationWithRinging}s</td>
                    <td className="p-3 text-sm text-slate-700 text-right border-r border-slate-100">{row.durationWithoutRinging}s</td>
                    <td className="p-3 text-sm text-slate-700 text-right border-r border-slate-100">{row.durationMinutes.toFixed(2)}m</td>
                    <td className="p-3 text-xs text-slate-700 truncate max-w-[150px] border-r border-slate-100" title={row.remarks}>{row.remarks || '—'}</td>
                    <td className="p-3 text-sm text-slate-700 text-right border-r border-slate-100">{row.timeDurationInSecond}s</td>
                    <td className="p-3 text-xs font-semibold text-slate-750 border-r border-slate-100">{row.auditorName}</td>
                    <td className="p-3 text-sm text-slate-700 text-right border-r border-slate-100">{row.timeGap}s</td>

                    {/* Play Recording Button */}
                    <td className="p-3 text-sm border-r border-slate-100">
                      <button
                        onClick={() => onPlayRecording(row)}
                        className="inline-flex items-center gap-1 px-3 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        Play
                      </button>
                    </td>

                    {/* View Transcript Button */}
                    <td className="p-3 text-sm border-r border-slate-100">
                      <button
                        onClick={() => onViewTranscript(row)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold rounded-lg transition-colors cursor-pointer"
                      >
                        <FileText className="w-3 h-3" />
                        Transcript
                      </button>
                    </td>

                    <td className="p-3 text-sm text-slate-700 text-right border-r border-slate-100">{row.actualAudioDuration}s</td>
                    <td className="p-3 text-sm text-slate-700 text-right border-r border-slate-100">{row.fileSize} KB</td>

                    {/* Duration Mismatch Status Badge */}
                    <td className="p-3 text-sm border-r border-slate-100">
                      <StatusBadge type="mismatch" value={row.durationMismatch} />
                    </td>

                    {/* AI Category */}
                    <td className="p-3 text-sm border-r border-slate-100">
                      <StatusBadge type="aiCategory" value={row.aiCategory} />
                    </td>

                    {/* AI Remarks with Tooltip on Hover */}
                    <td className="p-3 text-xs text-slate-700 truncate max-w-[250px] relative group border-r border-slate-100" title={row.aiRemarks}>
                      <span className="block truncate">{row.aiRemarks}</span>
                      <div className="absolute left-0 bottom-full mb-1 w-64 p-2 bg-slate-900 text-white text-[11px] rounded-lg shadow-lg hidden group-hover:block z-30 leading-snug">
                        {row.aiRemarks}
                      </div>
                    </td>

                    {/* AI Confidence */}
                    <td className="p-3 text-sm border-r border-slate-100">
                      <StatusBadge type="confidence" value={row.aiConfidence} />
                    </td>

                    {/* Inline-editable Audit Status */}
                    <td className="p-3 text-sm border-r border-slate-100">
                      <select
                        value={row.auditStatus}
                        onChange={(e) => onUpdateStatus(row.taskId, e.target.value as any)}
                        className={`px-2.5 py-1 rounded-md text-xs font-bold border focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer transition-colors ${getAuditStatusColorSelect(
                          row.auditStatus
                        )}`}
                      >
                        <option value="Pending">Pending</option>
                        <option value="Reviewed">Reviewed</option>
                        <option value="Approved">Approved</option>
                        <option value="Flagged">Flagged</option>
                      </select>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
