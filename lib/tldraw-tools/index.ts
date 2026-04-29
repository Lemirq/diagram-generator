import type { Editor } from '@tldraw/tldraw'
import { createShapes } from './create-shapes'
import { updateShapes } from './update-shapes'
import { deleteShapes } from './delete-shapes'
import { getSceneSummary } from './get-scene-summary'
import { clearCanvas } from './clear-canvas'
import { exaSearch } from '@/lib/tools/exa-search'

export type TldrawToolName =
  | 'create_shapes'
  | 'update_shapes'
  | 'delete_shapes'
  | 'get_scene_summary'
  | 'clear_canvas'
  | 'exa_search'

export async function executeTldrawTool(
  name: TldrawToolName,
  args: unknown,
  editor: Editor,
): Promise<string> {
  switch (name) {
    case 'create_shapes':    return createShapes(args as any, editor)
    case 'update_shapes':    return updateShapes(args as any, editor)
    case 'delete_shapes':    return deleteShapes(args as any, editor)
    case 'get_scene_summary': return getSceneSummary({}, editor)
    case 'clear_canvas':     return clearCanvas({}, editor)
    case 'exa_search':       return exaSearch(args as any)
    default: return `Error: unknown tool "${name}"`
  }
}

export const TLDRAW_TOOL_DEFINITIONS = [
  {
    type: 'function' as const,
    name: 'create_shapes',
    description: 'Add shapes to the tldraw canvas. Use batches of 3-10 shapes. Include a zoomToFit at the end of each batch to keep the diagram visible. Call repeatedly for large diagrams.',
    parameters: {
      type: 'object',
      properties: {
        shapes: {
          type: 'array',
          items: {
            type: 'object',
            required: ['type'],
            properties: {
              type: {
                type: 'string',
                enum: ['rectangle', 'ellipse', 'diamond', 'text', 'arrow', 'zoomToFit'],
                description: 'zoomToFit is a pseudo-element that fits all shapes into view.',
              },
              id: { type: 'string', description: 'Semantic snake_case ID. Required for all real shapes.' },
              x: { type: 'number' },
              y: { type: 'number' },
              width: { type: 'number', description: 'Shape width in pixels' },
              height: { type: 'number', description: 'Shape height in pixels' },
              label: { type: 'string', description: 'Text label displayed inside the shape' },
              color: {
                type: 'string',
                enum: ['black', 'blue', 'green', 'grey', 'light-blue', 'light-green', 'light-violet', 'orange', 'red', 'violet', 'yellow', 'white'],
              },
              fill: {
                type: 'string',
                enum: ['none', 'semi', 'solid'],
                description: '"none" = outline only, "semi" = translucent fill (good for zones), "solid" = filled',
              },
              opacity: { type: 'number', description: '0.0-1.0. Use 0.15-0.3 for zone backgrounds.' },
              dash: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
              // text shapes
              text: { type: 'string', description: 'Text content (for type=text shapes)' },
              size: { type: 'string', enum: ['s', 'm', 'l', 'xl'], description: 'Text/stroke size' },
              // arrows
              startId: { type: 'string', description: 'Semantic ID of source shape' },
              endId: { type: 'string', description: 'Semantic ID of target shape' },
              arrowhead: { type: 'string', enum: ['arrow', 'none', 'dot', 'bar'] },
            },
          },
        },
      },
      required: ['shapes'],
    },
  },
  {
    type: 'function' as const,
    name: 'update_shapes',
    description: 'Modify existing shapes by their semantic ID.',
    parameters: {
      type: 'object',
      properties: {
        updates: {
          type: 'array',
          items: {
            type: 'object',
            required: ['id', 'changes'],
            properties: {
              id: { type: 'string' },
              changes: {
                type: 'object',
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                  width: { type: 'number' },
                  height: { type: 'number' },
                  label: { type: 'string' },
                  color: { type: 'string' },
                  fill: { type: 'string', enum: ['none', 'semi', 'solid'] },
                  opacity: { type: 'number' },
                  dash: { type: 'string' },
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
    name: 'delete_shapes',
    description: 'Remove shapes by semantic ID.',
    parameters: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' } },
      },
      required: ['ids'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_scene_summary',
    description: 'Get a summary of all shapes currently on the canvas.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'clear_canvas',
    description: 'Remove all shapes from the canvas.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'exa_search',
    description: 'Search the web to research a topic before drawing.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string' },
      },
      required: ['query'],
    },
  },
]
