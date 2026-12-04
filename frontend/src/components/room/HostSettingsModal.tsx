import { X } from 'lucide-react';
import { useState } from 'react';
import { Room } from '../../types';

interface HostSettingsModalProps {
  open: boolean;
  room: Room;
  onClose: () => void;
  onSave: (patch: Partial<Room>) => void;
  onCloseRoom: () => void;
}

export function HostSettingsModal({
  open,
  room,
  onClose,
  onSave,
  onCloseRoom,
}: HostSettingsModalProps) {
  const [allowMemberAdd, setAllowMemberAdd] = useState(room.allowMemberAdd);
  const [allowMemberControl, setAllowMemberControl] = useState(room.allowMemberControl);
  const [voteSkipEnabled, setVoteSkipEnabled] = useState(room.voteSkipEnabled);
  const [queueLocked, setQueueLocked] = useState(room.queueLocked);
  const [preventDuplicates, setPreventDuplicates] = useState(room.preventDuplicates);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="w-full max-w-md rounded-2xl border border-amber-500/25 bg-[#120e1a] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-white">
            Host Room Settings
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 text-sm">
          {[
            {
              label: 'Lock Queue (Host only)',
              val: queueLocked,
              set: setQueueLocked,
            },
            {
              label: 'Allow Members to Add Songs',
              val: allowMemberAdd,
              set: setAllowMemberAdd,
            },
            {
              label: 'Allow Members to Control Player',
              val: allowMemberControl,
              set: setAllowMemberControl,
            },
            {
              label: 'Enable Vote Skip',
              val: voteSkipEnabled,
              set: setVoteSkipEnabled,
            },
            {
              label: 'Prevent Duplicate Songs',
              val: preventDuplicates,
              set: setPreventDuplicates,
            },
          ].map((item, idx) => (
            <label
              key={idx}
              className="flex items-center justify-between rounded-xl bg-black/40 px-3.5 py-2.5"
            >
              <span className="text-xs text-zinc-200">{item.label}</span>
              <input
                type="checkbox"
                checked={item.val}
                onChange={(e) => item.set(e.target.checked)}
                className="accent-amber-500"
              />
            </label>
          ))}
        </div>

        <div className="mt-6 flex items-center justify-between">
          <button
            onClick={onCloseRoom}
            className="rounded-xl border border-red-500/40 bg-red-950/50 px-3.5 py-2 text-xs font-semibold text-red-300 hover:bg-red-900/60"
          >
            Close Room
          </button>

          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="rounded-xl border border-white/10 px-4 py-2 text-xs text-zinc-300"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                onSave({
                  allowMemberAdd,
                  allowMemberControl,
                  voteSkipEnabled,
                  queueLocked,
                  preventDuplicates,
                });
                onClose();
              }}
              className="rounded-xl bg-gradient-to-r from-red-700 to-amber-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Save Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
