import { useEffect, useState } from 'react';
import Modal from '@/components/ui/Modal';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import ChipGroup from './ChipGroup';
import {
  useAdminUpdateTalentUser,
  useAdminUpdateBasicProfile,
} from '@/hooks/useAdminTalentEdit';
import {
  signupEmploymentTypes,
  signupIntentFromEmploymentTypes,
  type SignupIntent,
} from '../../../../../shared/src/signupCategories';

interface EditBasicDetailsDialogProps {
  open: boolean;
  onClose: () => void;
  userId: string;
  email: string | null;
  fullName: string;
  phone: string | null;
  employmentType: ('salary' | 'freelance' | 'partner_program')[];
}

function splitName(fullName: string) {
  const parts = (fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: '', middle: '', last: '' };
  if (parts.length === 1) return { first: parts[0], middle: '', last: '' };
  if (parts.length === 2) return { first: parts[0], middle: '', last: parts[1] };
  return {
    first: parts[0],
    middle: parts.slice(1, -1).join(' '),
    last: parts[parts.length - 1],
  };
}

function joinName(first: string, middle: string, last: string) {
  return [first, middle, last].map((s) => s.trim()).filter(Boolean).join(' ');
}

const WORK_PREFERENCE_OPTIONS = [
  { value: 'partner', label: 'Partner Program' },
  { value: 'jobs', label: 'Jobs' },
  { value: 'both', label: 'Both' },
];

export default function EditBasicDetailsDialog({
  open,
  onClose,
  userId,
  email,
  fullName,
  phone,
  employmentType,
}: EditBasicDetailsDialogProps) {
  const [first, setFirst] = useState('');
  const [middle, setMiddle] = useState('');
  const [last, setLast] = useState('');
  const [phoneVal, setPhoneVal] = useState('');
  const [workPreference, setWorkPreference] = useState<SignupIntent | ''>('');

  useEffect(() => {
    if (!open) return;
    const split = splitName(fullName);
    setFirst(split.first);
    setMiddle(split.middle);
    setLast(split.last);
    setPhoneVal(phone ?? '');
    setWorkPreference(signupIntentFromEmploymentTypes(employmentType) ?? '');
  }, [open, fullName, phone, employmentType]);

  const updateUser = useAdminUpdateTalentUser(userId);
  const updateBasic = useAdminUpdateBasicProfile(userId);
  const saving = updateUser.isPending || updateBasic.isPending;

  const handleSave = async () => {
    const newFullName = joinName(first, middle, last);
    if (!newFullName) return;

    try {
      await updateUser.mutateAsync({
        full_name: newFullName,
        phone: phoneVal.trim() || undefined,
      });
      await updateBasic.mutateAsync({
        employment_type: workPreference
          ? (signupEmploymentTypes(workPreference) as ('salary' | 'partner_program')[])
          : null,
      });
      onClose();
    } catch {
      // toasts handled by hook
    }
  };

  return (
    <Modal isOpen={open} onClose={onClose} title="Edit Basic Details" size="lg">
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            label="First Name"
            value={first}
            onChange={(e) => setFirst(e.target.value)}
            required
          />
          <Input
            label="Middle Name"
            value={middle}
            onChange={(e) => setMiddle(e.target.value)}
          />
          <Input
            label="Last Name"
            value={last}
            onChange={(e) => setLast(e.target.value)}
          />
        </div>
        <Input
          label="Email"
          value={email ?? ''}
          disabled
          helperText="Email is the auth identity and can't be edited here."
        />
        <Input
          label="Phone Number"
          value={phoneVal}
          onChange={(e) => setPhoneVal(e.target.value)}
          placeholder="+91…"
        />
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
          <ChipGroup
            label="Work Preference"
            options={WORK_PREFERENCE_OPTIONS}
            value={workPreference ? [workPreference] : []}
            onChange={(next) =>
              setWorkPreference((next[0] as SignupIntent | undefined) ?? '')
            }
            multi={false}
          />
          <p className="mt-2 text-xs text-gray-500">
            Matches the talent&apos;s signup choice. Partner Program includes
            subscriptions and assignments.
          </p>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} loading={saving} disabled={!first.trim()}>
            Save
          </Button>
        </div>
      </div>
    </Modal>
  );
}
