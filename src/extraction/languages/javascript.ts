import { getNodeText, getChildByField, hasChildOfType, hasAncestorOfType, resolveClassFieldBody, extractEsModuleImport } from '../tree-sitter-helpers';
import type { LanguageExtractor } from '../tree-sitter-types';
import { classifyTsClassMember } from './typescript';

export const javascriptExtractor: LanguageExtractor = {
  functionTypes: ['function_declaration', 'arrow_function', 'function_expression'],
  classTypes: ['class_declaration'],
  methodTypes: ['method_definition', 'field_definition'],
  // JS `field_definition` ≙ TS `public_field_definition`: plain fields are
  // properties, function-valued fields are methods (#808).
  classifyMethodNode: classifyTsClassMember,
  interfaceTypes: [],
  structTypes: [],
  enumTypes: [],
  typeAliasTypes: [],
  importTypes: ['import_statement'],
  callTypes: ['call_expression'],
  variableTypes: ['lexical_declaration', 'variable_declaration'],
  nameField: 'name',
  // JS `field_definition` names its key the `property` field (TS's
  // public_field_definition uses `name`). Without this, JS class fields —
  // including arrow-function handler fields — extracted no name and produced
  // no node at all (#808).
  resolveName: (node, source) => {
    if (node.type === 'field_definition') {
      const prop = getChildByField(node, 'property');
      if (prop) return getNodeText(prop, source);
    }
    return undefined;
  },
  bodyField: 'body',
  resolveBody: (node, bodyField) => resolveClassFieldBody(node, 'field_definition', bodyField),
  paramsField: 'parameters',
  getSignature: (node, source) => {
    const params = getChildByField(node, 'parameters');
    return params ? getNodeText(params, source) : undefined;
  },
  isExported: (node) => hasAncestorOfType(node, 'export_statement'),
  isAsync: (node) => hasChildOfType(node, 'async'),
  isConst: (node) => node.type === 'lexical_declaration' && hasChildOfType(node, 'const'),
  extractImport: extractEsModuleImport,
};
