import { TEMPLATES, type Template } from './templates';
import { fromProgram, type WorkspaceJson } from './workspace';

/** 把模板的 Program 转成可直接载入 Blockly 画布的工作区 JSON。 */
export function templateWorkspace(template: Template): WorkspaceJson {
  return fromProgram(template.program);
}

export function allTemplateWorkspaces(): Record<string, WorkspaceJson> {
  return Object.fromEntries(
    TEMPLATES.map((template) => [template.id, templateWorkspace(template)]),
  );
}
