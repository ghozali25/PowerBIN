// SweetAlert2 dialogs/toasts (same library PowerBA uses), styled
// PowerBIN navy/orange. All confirm/prompt/toast UI goes through here —
// no browser prompt()/confirm()/alert().
import Swal from 'sweetalert2'

const base = {
  confirmButtonColor: '#f97316',
  cancelButtonColor: '#64748b',
  background: '#16213a',
  color: '#f4f7fc',
  customClass: { popup: 'powerbin-swal' },
}

export function swalToast(kind: 'info' | 'warning' | 'error', message: string): void {
  void Swal.fire({
    ...base,
    toast: true,
    position: 'bottom-end',
    icon: kind === 'info' ? 'success' : kind,
    title: message,
    showConfirmButton: false,
    timer: kind === 'error' ? 8000 : 3500,
    timerProgressBar: true,
  })
}

export async function swalPrompt(title: string, value: string, label?: string): Promise<string | null> {
  const result = await Swal.fire({
    ...base,
    title,
    input: 'text',
    inputLabel: label,
    inputValue: value,
    showCancelButton: true,
    confirmButtonText: 'OK',
    inputValidator: (v) => (v.trim() ? null : 'Required'),
  })
  return result.isConfirmed ? String(result.value).trim() : null
}

export async function swalConfirm(title: string, text: string, confirmText = 'Delete', destructive = true): Promise<boolean> {
  const result = await Swal.fire({
    ...base,
    title,
    text,
    icon: 'warning',
    showCancelButton: true,
    confirmButtonText: confirmText,
    confirmButtonColor: destructive ? '#dc2626' : base.confirmButtonColor,
  })
  return result.isConfirmed
}

export async function swalInfo(title: string, text: string): Promise<void> {
  await Swal.fire({ ...base, title, text, icon: 'info', confirmButtonText: 'OK' })
}
