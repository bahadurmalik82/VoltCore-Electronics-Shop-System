/**
 * Keyboard navigation helper: pressing Enter inside a form moves focus
 * to the next focusable input/select/textarea/button (with data-enter-submit
 * on the final field or submit button).
 */
export function handleEnterNext(e) {
  if (e.key !== 'Enter') return;
  const target = e.target;
  if (!target || target.tagName === 'TEXTAREA') return;
  if (target.tagName === 'BUTTON' || target.type === 'submit') return;
  if (target.dataset?.enterSubmit === 'true') return;

  const form = target.form || target.closest('[data-enter-form]');
  if (!form) return;

  const focusables = Array.from(
    form.querySelectorAll(
      'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"]), button[type="submit"]:not([disabled]), button[data-enter-target="true"]:not([disabled])'
    )
  ).filter((el) => el.offsetParent !== null);

  const index = focusables.indexOf(target);
  if (index >= 0 && index < focusables.length - 1) {
    e.preventDefault();
    const next = focusables[index + 1];
    next.focus();
    if (next.select && next.tagName === 'INPUT' && next.type !== 'date') {
      next.select();
    }
  }
}
