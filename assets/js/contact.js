/* Submit to Formspree without navigating away. Never discard an unconfirmed message. */
(() => {
  'use strict';
  const form = document.querySelector('#portfolio-contact');
  const fields = document.querySelector('#contact-fields');
  const status = document.querySelector('#contact-status');
  const unavailable = document.querySelector('#contact-unavailable');
  const title = document.querySelector('#contact-status-title');
  const detail = document.querySelector('#contact-status-detail');
  const clearForm = document.querySelector('#clear-form');
  const sendLabel = document.querySelector('#send-label');
  if (![form, fields, status, unavailable, title, detail, clearForm, sendLabel].every(Boolean)) return;

  const endpoint = form.getAttribute('action') || '';
  if (!/^https:\/\/formspree\.io\/f\/[a-zA-Z0-9]+$/.test(endpoint) || !window.fetch || !window.AbortController) return;
  let pending = false;
  fields.disabled = false;
  unavailable.hidden = true;

  function show(kind, heading, text) {
    status.dataset.state = kind;
    title.textContent = heading;
    detail.textContent = text;
    status.hidden = false;
  }

  function hideStatus() { status.hidden = true; }
  form.addEventListener('input', () => { if (!pending) hideStatus(); });
  clearForm.addEventListener('click', () => {
    if (pending) return;
    const hasDraft = [...form.querySelectorAll('input, textarea, select')].some(el => el.value.trim());
    if (hasDraft && !window.confirm('Clear all contact details and your message?')) return;
    form.reset();
    hideStatus();
    document.querySelector('#full-name').focus();
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending || !form.reportValidity()) return;
    if (form.getAttribute('action') !== endpoint) {
      show('error', 'Unable to Send', 'The form configuration has changed. Please use LinkedIn to get in touch.');
      return;
    }
    const body = new FormData(form); // Capture before disabling fields.
    pending = true;
    fields.disabled = true;
    sendLabel.textContent = 'Sending…';
    form.setAttribute('aria-busy', 'true');
    show('pending', 'Sending Your Message…', 'Please keep this page open while we confirm your submission.');
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 25000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST', body, headers: { Accept: 'application/json' },
        signal: controller.signal, redirect: 'error', credentials: 'omit'
      });
      const result = await response.json().catch(() => null);
      if (response.ok && result && typeof result === 'object' && result.ok !== false && !result.error && !result.errors && !result.captcha) {
        form.reset();
        show('success', 'Thank You for Reaching Out!', 'Your message has been submitted successfully. I appreciate your interest and the opportunity to connect. I look forward to reviewing your inquiry and getting back to you.');
      } else if (response.status === 429) {
        show('error', 'Submission Limit Reached', 'Your message has been kept. Please try again later or connect on LinkedIn.');
      } else if (response.status >= 400 && response.status < 500) {
        show('error', 'Message Not Accepted', 'Your information has been kept. Check your details or contact me on LinkedIn.');
      } else {
        show('error', 'Submission Could Not Be Confirmed', 'Your message has been kept. It may have reached Formspree; please avoid repeatedly sending it. You can also connect on LinkedIn.');
      }
    } catch (error) {
      show('error', 'Submission Could Not Be Confirmed', 'A connection problem or timeout prevented confirmation. Your message has been kept. It may have reached Formspree; please avoid repeatedly sending it. You can also connect on LinkedIn.');
    } finally {
      window.clearTimeout(timeout);
      pending = false;
      fields.disabled = false;
      sendLabel.textContent = 'Send Message';
      form.removeAttribute('aria-busy');
      status.focus();
    }
  });
})();
