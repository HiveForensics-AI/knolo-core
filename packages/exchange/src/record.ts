import { types as utilTypes } from 'node:util';

const ARRAY_IS_ARRAY = Array.isArray;
const HAS_OWN = Object.prototype.hasOwnProperty;
const OBJ_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const REFLECT_APPLY = Reflect.apply;

const IS_DATE = utilTypes.isDate;
const IS_MAP = utilTypes.isMap;
const IS_SET = utilTypes.isSet;
const IS_REGEXP = utilTypes.isRegExp;
const IS_NATIVE_ERROR = utilTypes.isNativeError;
const IS_ANY_ARRAY_BUFFER = utilTypes.isAnyArrayBuffer;
const IS_ARRAY_BUFFER_VIEW = utilTypes.isArrayBufferView;
const IS_PROMISE = utilTypes.isPromise;
const IS_WEAK_MAP = utilTypes.isWeakMap;
const IS_WEAK_SET = utilTypes.isWeakSet;
const IS_BOXED_PRIMITIVE = utilTypes.isBoxedPrimitive;
const IS_MAP_ITERATOR = utilTypes.isMapIterator;
const IS_SET_ITERATOR = utilTypes.isSetIterator;
const IS_GENERATOR_OBJECT = utilTypes.isGeneratorObject;
const IS_ARGUMENTS_OBJECT = utilTypes.isArgumentsObject;

const NON_RECORD_SINGLETONS = new Set<object>([
  Math,
  JSON,
  Reflect,
  Date.prototype,
  Map.prototype,
  Set.prototype,
  RegExp.prototype,
  WeakMap.prototype,
  WeakSet.prototype,
  Promise.prototype,
  Error.prototype,
  ArrayBuffer.prototype,
  DataView.prototype,
]);
if (typeof Atomics === 'object' && Atomics !== null) {
  NON_RECORD_SINGLETONS.add(Atomics);
}
if (typeof SharedArrayBuffer === 'function') {
  NON_RECORD_SINGLETONS.add(SharedArrayBuffer.prototype);
}

export function hasOwnProp(target: object, key: PropertyKey): boolean {
  return REFLECT_APPLY(HAS_OWN, target, [key]);
}

export function isPlainRecord(
  value: unknown
): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  try {
    if (
      NON_RECORD_SINGLETONS.has(value) ||
      ARRAY_IS_ARRAY(value) ||
      IS_DATE(value) ||
      IS_MAP(value) ||
      IS_SET(value) ||
      IS_REGEXP(value) ||
      IS_NATIVE_ERROR(value) ||
      IS_ANY_ARRAY_BUFFER(value) ||
      IS_ARRAY_BUFFER_VIEW(value) ||
      IS_PROMISE(value) ||
      IS_WEAK_MAP(value) ||
      IS_WEAK_SET(value) ||
      IS_BOXED_PRIMITIVE(value) ||
      IS_MAP_ITERATOR(value) ||
      IS_SET_ITERATOR(value) ||
      IS_GENERATOR_OBJECT(value) ||
      IS_ARGUMENTS_OBJECT(value)
    ) {
      return false;
    }
    const proto = OBJ_GET_PROTOTYPE_OF(value);
    if (proto !== null && proto !== Object.prototype) {
      const grandProto = OBJ_GET_PROTOTYPE_OF(proto);
      if (grandProto !== null) {
        // Allow plain-object prototype delegation (e.g. Object.create({ ... })),
        // while rejecting class instances, built-in prototypes, iterators, and
        // Proxies wrapping built-ins (whose prototype defines own constructor or Symbol.toStringTag).
        const isPlainDelegatedProto =
          (grandProto === Object.prototype ||
            OBJ_GET_PROTOTYPE_OF(grandProto) === null) &&
          !hasOwnProp(proto, 'constructor') &&
          !hasOwnProp(proto, Symbol.toStringTag);
        if (!isPlainDelegatedProto) {
          return false;
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}
