import '@testing-library/jest-dom/vitest';

// JSDOM does not implement HTMLDialogElement.showModal/close natively.
if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
}
