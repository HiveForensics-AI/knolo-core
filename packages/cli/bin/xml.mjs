const TOKEN =
  /<!--[^]*?-->|<!\[CDATA\[([^]*?)\]\]>|<\?[^]*?\?>|<![^>]*>|<\/[^>]*>|<([^\s/<>]+)(?=[\s/>])((?:[^<>"']|"[^<"]*"|'[^<']*')*?)(\/?)>/uy;
const ATTRIBUTE = /\s([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu;
const CHARACTERS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
// Nested elements are read with nested calls. No real document is this deep.
const MAX_DEPTH = 1000;

/**
 * Parses XML into elements with a local `name`, its `namespace`, `attributes`
 * by local name, and `children`, which are elements and strings. Entities that
 * a document defines are not replaced. `take` gets each element when it is
 * complete, and returns true to leave it out of the result. This keeps the
 * memory small for long lists.
 */
export function parseXml(bytes, take = () => false) {
  const xml = decodeXml(bytes);
  const root = { name: '', namespace: '', attributes: {}, children: [] };
  const open = [{ element: root, namespaces: new Map() }];
  let index = 0;
  const addText = (text) => {
    if (text) open.at(-1).element.children.push(text);
  };
  const close = () => {
    const { element } = open.pop();
    if (take(element)) open.at(-1).element.children.pop();
  };
  while (index < xml.length) {
    const start = xml.indexOf('<', index);
    if (start < 0) break;
    addText(decodeEntities(xml.slice(index, start)));
    TOKEN.lastIndex = start;
    const match = TOKEN.exec(xml);
    if (!match) throw new Error('XML tag is not complete.');
    index = TOKEN.lastIndex;
    const [token, data, qualifiedName, rest, selfClosing] = match;
    if (data) addText(data);
    if (token.startsWith('</')) {
      if (open.length === 1) throw new Error('XML element is not open.');
      close();
    }
    if (!qualifiedName) continue;
    let { namespaces } = open.at(-1);
    const attributes = {};
    for (const [, name, double, single] of rest.matchAll(ATTRIBUTE)) {
      const value = decodeEntities(double ?? single);
      const [prefix, local] = splitName(name);
      if (prefix === 'xmlns' || name === 'xmlns') {
        namespaces = new Map(namespaces);
        namespaces.set(prefix ? local : '', value);
      } else {
        attributes[local] = value;
      }
    }
    const [prefix, name] = splitName(qualifiedName);
    const namespace = namespaces.get(prefix) ?? '';
    const element = { name, namespace, attributes, children: [] };
    open.at(-1).element.children.push(element);
    open.push({ element, namespaces });
    if (open.length > MAX_DEPTH) throw new Error('XML is nested too deeply.');
    if (selfClosing) close();
  }
  if (open.length > 1) throw new Error('XML element is not closed.');
  return root;
}

function decodeXml(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return new TextDecoder('utf-16be').decode(bytes);
  return new TextDecoder().decode(bytes);
}

function splitName(name) {
  const colon = name.indexOf(':');
  return colon < 0 ? ['', name] : [name.slice(0, colon), name.slice(colon + 1)];
}

function decodeEntities(text) {
  if (!text.includes('&')) return text;
  return text.replace(
    /&(?:#x([\da-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/giu,
    (entity, hex, decimal, name) => {
      if (name) return CHARACTERS[name.toLowerCase()];
      const code = hex ? parseInt(hex, 16) : Number(decimal);
      return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    }
  );
}
