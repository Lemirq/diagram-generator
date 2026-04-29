import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { createElements } from './create-elements'
import { updateElements } from './update-elements'
import { deleteElements } from './delete-elements'
import { getSceneSummary } from './get-scene-summary'
import { clearCanvas } from './clear-canvas'
import { addFromMermaid } from './add-from-mermaid'

export type ToolName =
  | 'create_elements'
  | 'update_elements'
  | 'delete_elements'
  | 'get_scene_summary'
  | 'clear_canvas'
  | 'add_from_mermaid'

export async function executeTool(
  name: ToolName,
  args: unknown,
  api: ExcalidrawImperativeAPI
): Promise<string> {
  switch (name) {
    case 'create_elements': return createElements(args as any, api)
    case 'update_elements': return updateElements(args as any, api)
    case 'delete_elements': return deleteElements(args as any, api)
    case 'get_scene_summary': return getSceneSummary({} as any, api)
    case 'clear_canvas': return clearCanvas({} as any, api)
    case 'add_from_mermaid': return addFromMermaid(args as any, api)
    default: return `Error: unknown tool "${name}"`
  }
}

// JSON schemas for OpenAI Realtime session config
export const TOOL_DEFINITIONS = [
  {
    type: 'function' as const,
    name: 'create_elements',
    description: 'Add new shapes to the Excalidraw canvas. Use for creating rectangles, ellipses, diamonds, arrows, text labels, and lines.',
    parameters: {
      type: 'object',
      properties: {
        elements: {
          type: 'array',
          items: {
            type: 'object',
            required: ['id', 'type', 'x', 'y'],
            properties: {
              id: { type: 'string', description: 'Semantic snake_case ID, e.g. "auth_service"' },
              type: { type: 'string', enum: ['rectangle', 'ellipse', 'diamond', 'arrow', 'text', 'line'] },
              x: { type: 'number' },
              y: { type: 'number' },
              width: { type: 'number' },
              height: { type: 'number' },
              label: { type: 'string', description: 'Text displayed inside the shape' },
              style: {
                type: 'object',
                properties: {
                  strokeColor: { type: 'string' },
                  backgroundColor: { type: 'string' },
                  roughness: { type: 'number', enum: [0, 1] },
                  strokeStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
                  strokeWidth: { type: 'number', enum: [1, 2, 3] },
                },
              },
              startBinding: { type: 'string', description: 'Semantic ID of source element for arrows' },
              endBinding: { type: 'string', description: 'Semantic ID of target element for arrows' },
            },
          },
        },
      },
      required: ['elements'],
    },
  },
  {
    type: 'function' as const,
    name: 'update_elements',
    description: 'Modify existing elements on the canvas by their semantic ID. Use to move, resize, relabel, or restyle elements.',
    parameters: {
      type: 'object',
      properties: {
        updates: {
          type: 'array',
          items: {
            type: 'object',
            required: ['id', 'changes'],
            properties: {
              id: { type: 'string', description: 'Semantic ID of the element to update' },
              changes: {
                type: 'object',
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                  width: { type: 'number' },
                  height: { type: 'number' },
                  label: { type: 'string' },
                  style: {
                    type: 'object',
                    properties: {
                      strokeColor: { type: 'string' },
                      backgroundColor: { type: 'string' },
                      roughness: { type: 'number', enum: [0, 1] },
                      strokeStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
                      strokeWidth: { type: 'number', enum: [1, 2, 3] },
                    },
                  },
                },
              },
            },
          },
        },
      },
      required: ['updates'],
    },
  },
  {
    type: 'function' as const,
    name: 'delete_elements',
    description: 'Remove elements from the canvas by their semantic ID. Also removes any arrows bound to deleted elements.',
    parameters: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, description: 'Semantic IDs of elements to delete' },
      },
      required: ['ids'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_scene_summary',
    description: 'Get a concise text summary of all current elements on the canvas. Call this before making updates if you are unsure what is currently on the canvas.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'clear_canvas',
    description: 'Remove all elements from the canvas and reset the diagram.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'add_from_mermaid',
    description: 'Parse a mermaid diagram syntax string and add the resulting elements to the canvas. Useful for quickly bootstrapping structured diagrams.',
    parameters: {
      type: 'object',
      properties: {
        syntax: { type: 'string', description: 'Valid mermaid diagram syntax, e.g. "graph LR\\n  A --> B"' },
      },
      required: ['syntax'],
    },
  },
]
