type DomElementOptions =
  | string
  | {
      cls?: string | string[];
      text?: string | DocumentFragment;
    };

interface ElementFactories {
  createEl<K extends keyof HTMLElementTagNameMap>(
    this: HTMLElement,
    tag: K,
    options?: DomElementOptions,
    callback?: (element: HTMLElementTagNameMap[K]) => void,
  ): HTMLElementTagNameMap[K];
  createDiv(
    this: HTMLElement,
    options?: DomElementOptions,
    callback?: (element: HTMLDivElement) => void,
  ): HTMLDivElement;
  createSpan(
    this: HTMLElement,
    options?: DomElementOptions,
    callback?: (element: HTMLSpanElement) => void,
  ): HTMLSpanElement;
}

export function installDomFactories(win: NonNullable<Document['defaultView']>): void {
  const proto = win.HTMLElement.prototype as unknown as ElementFactories;

  proto.createEl = function <K extends keyof HTMLElementTagNameMap>(
    this: HTMLElement,
    tag: K,
    options?: DomElementOptions,
    callback?: (element: HTMLElementTagNameMap[K]) => void,
  ): HTMLElementTagNameMap[K] {
    const element = this.ownerDocument.createElement(tag);
    if (typeof options === 'string') {
      element.className = options;
    } else if (options) {
      if (options.cls !== undefined) {
        element.className = Array.isArray(options.cls) ? options.cls.join(' ') : options.cls;
      }
      if (options.text !== undefined) {
        if (typeof options.text === 'string') element.textContent = options.text;
        else element.appendChild(options.text);
      }
    }
    callback?.(element);
    this.appendChild(element);
    return element;
  };

  proto.createDiv = function (
    this: HTMLElement,
    options?: DomElementOptions,
    callback?: (element: HTMLDivElement) => void,
  ): HTMLDivElement {
    return this.createEl('div', options, callback);
  };

  proto.createSpan = function (
    this: HTMLElement,
    options?: DomElementOptions,
    callback?: (element: HTMLSpanElement) => void,
  ): HTMLSpanElement {
    return this.createEl('span', options, callback);
  };
}
