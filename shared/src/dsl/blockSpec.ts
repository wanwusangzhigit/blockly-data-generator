import { CATEGORIES, NODE_REGISTRY, type ParamSpec } from './registry';

/** expr_list 用语句链承载，需要一个带 previous/nextStatement 的辅助块。 */
export const LIST_ITEM_BLOCK = 'list_item';

/** 与 Blockly.defineBlocksWithJsonArray 兼容的 JSON 定义。 */
export interface BlockArg {
  type: string;
  name?: string;
  text?: string;
  value?: number;
  checked?: boolean;
  options?: [string, string][];
  check?: string | null;
}

export interface BlockDefinition {
  type: string;
  message0: string;
  args0: BlockArg[];
  output?: null;
  previousStatement?: null;
  nextStatement?: null;
  colour: number;
  tooltip: string;
}

export interface ToolboxCategory {
  id: string;
  label: string;
  blocks: string[];
}

/** 参数 → 积木输入名。weight_range 拆成两个 value input。 */
export function inputNames(param: ParamSpec): string[] {
  if (param.type === 'weight_range') return ['WEIGHT_MIN', 'WEIGHT_MAX'];
  return [param.key.toUpperCase()];
}

function argsFor(param: ParamSpec): BlockArg[] {
  const name = param.key.toUpperCase();
  switch (param.type) {
    case 'expr':
      return [{ type: 'input_value', name, check: null }];
    case 'expr_list':
    case 'stmt_list':
      return [{ type: 'input_statement', name }];
    case 'weight_range':
      return [
        { type: 'input_value', name: 'WEIGHT_MIN', check: null },
        { type: 'input_value', name: 'WEIGHT_MAX', check: null },
      ];
    case 'number':
      return [{ type: 'field_number', name, value: Number(param.default ?? 0) }];
    case 'boolean':
      return [{ type: 'field_checkbox', name, checked: Boolean(param.default ?? false) }];
    case 'enum':
      return [
        {
          type: 'field_dropdown',
          name,
          options: (param.options ?? ['none']).map(
            (option) => [option, option] as [string, string],
          ),
        },
      ];
    case 'number_list':
      return [{ type: 'field_input', name, text: '' }];
    case 'string':
    case 'charset':
      return [{ type: 'field_input', name, text: String(param.default ?? '') }];
    default:
      return [];
  }
}

function categoryColour(category: string): number {
  const index = CATEGORIES.findIndex((item) => item.id === category);
  return (Math.max(index, 0) * 30 + 20) % 360;
}

export function buildBlockDefinitions(): BlockDefinition[] {
  const definitions: BlockDefinition[] = NODE_REGISTRY.map((node) => {
    const args0 = node.params.flatMap(argsFor);
    const message0 = [node.label, ...args0.map((_, index) => `%${index + 1}`)].join(' ');
    const base = {
      type: node.kind,
      message0,
      args0,
      colour: categoryColour(node.category),
      tooltip: node.description ?? node.label,
    };
    return node.role === 'expr'
      ? { ...base, output: null }
      : { ...base, previousStatement: null, nextStatement: null };
  });

  definitions.push({
    type: LIST_ITEM_BLOCK,
    message0: '项 %1',
    args0: [{ type: 'input_value', name: 'VALUE', check: null }],
    previousStatement: null,
    nextStatement: null,
    colour: 0,
    tooltip: '列表中的一项',
  });
  return definitions;
}

export const BLOCK_DEFINITIONS: readonly BlockDefinition[] = buildBlockDefinitions();

export function buildToolbox(): ToolboxCategory[] {
  return CATEGORIES.map((category) => ({
    id: category.id,
    label: category.label,
    blocks: NODE_REGISTRY.filter((node) => node.category === category.id).map(
      (node) => node.kind,
    ),
  })).filter((category) => category.blocks.length > 0);
}
