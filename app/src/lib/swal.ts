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

export async function swalPrompt(
  title: string,
  value: string,
  label?: string,
  opts?: { placeholder?: string; validator?: (v: string) => string | null },
): Promise<string | null> {
  const result = await Swal.fire({
    ...base,
    title,
    input: 'text',
    inputLabel: label,
    inputValue: value,
    inputPlaceholder: opts?.placeholder,
    showCancelButton: true,
    confirmButtonText: 'OK',
    // Validate inside the dialog so an invalid slug keeps the typed text
    // instead of closing and losing it to a toast.
    inputValidator: (v) => (v.trim() ? (opts?.validator?.(v) ?? null) : 'Required'),
    // Live state: the confirm button is disabled while the value is
    // invalid (it used to stay clickable and only complain on click),
    // with the reason shown under the input as you type.
    didOpen: (popup) => {
      const input = popup.querySelector<HTMLInputElement>('.swal2-input')
      const confirm = Swal.getConfirmButton()
      if (!input || !confirm) return
      const check = () => {
        const v = input.value
        const problem = v.trim() ? (opts?.validator?.(v) ?? null) : 'Required'
        confirm.disabled = problem !== null
        confirm.style.opacity = problem ? '0.55' : ''
        if (problem && v.trim()) Swal.showValidationMessage(problem)
        else Swal.resetValidationMessage()
      }
      input.addEventListener('input', check)
      check()
    },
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
