import path from 'node:path/posix';
import { parseXml } from './xml.mjs';
import { openZip } from './zip.mjs';

/** Opens a Word or Excel file and returns its main part. */
export function openOffice(bytes) {
  const main = new OfficePart(openZip(bytes), '').part('officeDocument');
  if (!main) throw new Error('No Office document.');
  return main;
}

/** One of the XML files in an Office file. It can refer to other parts. */
class OfficePart {
  #zip;
  #name;
  #parts;

  constructor(zip, name, { id, type } = {}) {
    this.#zip = zip;
    this.#name = name;
    this.id = id;
    this.type = type;
  }

  /** The root element, if the file has this part. `take` is for `parseXml`. */
  read(take) {
    const bytes = this.#zip.read(this.#name);
    const root = bytes && parseXml(bytes, take);
    return root?.children.find((child) => typeof child !== 'string');
  }

  /** The parts that this one refers to. */
  get parts() {
    const { dir, base } = path.parse(this.#name);
    const relations = path.join(dir, '_rels', `${base}.rels`);
    this.#parts ??= (
      new OfficePart(this.#zip, relations).read()?.children ?? []
    ).flatMap(({ attributes = {} }) => {
      const { Id: id, Type: type, Target: target } = attributes;
      if (!type || !target || attributes.TargetMode === 'External') return [];
      const name = path.resolve('/', dir, target).slice(1);
      // The rest of the type depends on how the file was saved.
      const kind = type.split('/').at(-1);
      return [new OfficePart(this.#zip, name, { id, type: kind })];
    });
    return this.#parts;
  }

  /** The first part with a type, such as `styles`. */
  part(type) {
    return this.parts.find((part) => part.type === type);
  }
}
