// The pre-account stages of the applications lane. Kept in one place so the
// lane's chips and any deep link agree on the labels + order.
export const APPLICATION_STAGES: { value: string; label: string; tone: string }[] = [
  { value: 'new', label: 'New', tone: 'bg-blue-50 text-blue-700 border-blue-200' },
  { value: 'share_form', label: 'Share form', tone: 'bg-sky-50 text-sky-700 border-sky-200' },
  { value: 'form_filled', label: 'Form filled', tone: 'bg-yellow-50 text-yellow-700 border-yellow-200' },
  { value: 'under_review', label: 'Under review', tone: 'bg-amber-50 text-amber-700 border-amber-200' },
  { value: 'shortlisted', label: 'Shortlisted', tone: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
];
