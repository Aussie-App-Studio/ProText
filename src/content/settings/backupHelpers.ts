import type React from 'react';
import { exportAllData, getAllStoredContacts, importAllData, type MessagesPlusBackup } from '../db';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export async function exportBackupFile(
  setStatus: (msg: string | null) => void,
  successMessage = '✓ Backup saved to your downloads!'
) {
  try {
    const backup = await exportAllData();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const dateStr = new Date().toISOString().slice(0, 10);
    downloadBlob(blob, `messages-plus-backup-${dateStr}.json`);
    setStatus(successMessage);
    setTimeout(() => setStatus(null), 4000);
  } catch (err: any) {
    alert(`Export failed: ${err.message}`);
  }
}

export async function importBackupFile(
  e: React.ChangeEvent<HTMLInputElement>,
  fileInputRef: React.RefObject<HTMLInputElement | null>,
  setStatus: (msg: string | null) => void,
  options?: { confirmPrompt?: boolean; reloadDelayMs?: number }
) {
  const file = e.target.files?.[0];
  if (!file) return;

  try {
    const text = await file.text();
    const parsed: MessagesPlusBackup = JSON.parse(text);
    if (!parsed.data || typeof parsed.data !== 'object') {
      throw new Error('Invalid ProText backup file format.');
    }

    if (
      options?.confirmPrompt &&
      !confirm('This will restore all saved groups, message templates, pastoral notes, aliases, and settings from the backup file. Proceed?')
    ) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const { counts } = await importAllData(parsed);
    const summary = Object.entries(counts)
      .map(([k, v]) => `${v} ${k}`)
      .join(', ');

    setStatus(`✓ Restored: ${summary || 'backup'}! Refreshing...`);
    setTimeout(() => {
      location.reload();
    }, options?.reloadDelayMs ?? 1500);
  } catch (err: any) {
    alert(`Import failed: ${err.message}`);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }
}

export async function exportGoogleContactsCsv(
  setStatus: (msg: string | null) => void,
  emptyAlertMessage = 'No local contacts found yet. Upload a Planning Center list or save contact names first.'
) {
  try {
    const contactsMap = await getAllStoredContacts();
    const list = Object.values(contactsMap || {});
    if (list.length === 0) {
      alert(emptyAlertMessage);
      return;
    }

    const csvLines = [
      'Given Name,Family Name,Name,Phone 1 - Type,Phone 1 - Value,E-mail 1 - Type,E-mail 1 - Value'
    ];

    for (const c of list) {
      const first = (c.firstName || c.name.split(/\s+/)[0] || '').replace(/"/g, '""');
      const last = (c.lastName || c.name.split(/\s+/).slice(1).join(' ') || '').replace(/"/g, '""');
      const full = (c.name || '').replace(/"/g, '""');
      const phone = (c.phone || '').replace(/"/g, '""');
      const email = (c.email || '').replace(/"/g, '""');

      csvLines.push(`"${first}","${last}","${full}","Mobile","${phone}","Home","${email}"`);
    }

    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    downloadBlob(blob, `google-contacts-import-${new Date().toISOString().slice(0, 10)}.csv`);

    setStatus(`✓ Exported ${list.length} contacts for Google Contacts!`);
    setTimeout(() => setStatus(null), 4000);
  } catch (err: any) {
    alert(`Export failed: ${err.message}`);
  }
}
