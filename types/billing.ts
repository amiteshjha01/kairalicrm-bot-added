export interface BillingRow {
  taskId: string;
  number: string;
  destinationNumber: string;
  callStartTime: string;
  problem: string;
  category: string;
  unpodRemarks: string;
  callConnectedTime: string;
  callEndTime: string;
  durationWithRinging: number; // in seconds
  durationWithoutRinging: number; // in seconds
  durationMinutes: number;
  remarks: string;
  timeDurationInSecond: number;
  auditorName: string;
  timeGap: number; // in seconds
  recordingUrl: string;
  transcript: string;
  actualAudioDuration: number; // in seconds
  fileSize: number; // in KB
  durationMismatch: 'Match' | 'Mismatch';
  aiCategory: string;
  aiRemarks: string;
  aiConfidence: number; // 0 - 100
  auditStatus: 'Pending' | 'Reviewed' | 'Approved' | 'Flagged';
}
