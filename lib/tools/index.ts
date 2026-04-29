import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { createElements } from './create-elements'
import { updateElements } from './update-elements'
import { deleteElements } from './delete-elements'
import { getSceneSummary } from './get-scene-summary'
import { clearCanvas } from './clear-canvas'
import { addFromMermaid } from './add-from-mermaid'
import { exaSearch } from './exa-search'
import type { TraceEvent } from '@/components/ActivityLog'

export type ToolName =
  | 'create_elements'
  | 'update_elements'
  | 'delete_elements'
  | 'get_scene_summary'
  | 'clear_canvas'
  | 'add_from_mermaid'
  | 'exa_search'

export async function executeTool(
  name: ToolName,
  args: unknown,
  api: ExcalidrawImperativeAPI,
  _emit?: (ev: Omit<TraceEvent, 'id' | 'ts'>) => void
): Promise<string> {
  switch (name) {
    case 'create_elements':   return createElements(args as any, api)
    case 'update_elements':   return updateElements(args as any, api)
    case 'delete_elements':   return deleteElements(args as any, api)
    case 'get_scene_summary': return getSceneSummary({} as any, api)
    case 'clear_canvas':      return clearCanvas({} as any, api)
    case 'add_from_mermaid':  return addFromMermaid(args as any, api)
    case 'exa_search':        return exaSearch(args as any)
    default: return `Error: unknown tool "${name}"`
  }
}

// JSON schemas for OpenAI Realtime session config
export const TOOL_DEFINITIONS = [
  {
    type: 'function' as const,
    name: 'create_elements',
    description: 'Add elements directly to the canvas. This is the primary drawing tool for both quick edits and full diagrams. For large diagrams, call it repeatedly in small batches of 3-10 real elements, optionally including cameraUpdate and delete pseudo-elements for viewport guidance and transformations.',
    parameters: {
      type: 'object',
      properties: {
        elements: {
          type: 'array',
          items: {
            type: 'object',
            required: ['type', 'x', 'y'],
            properties: {
              id: { type: 'string', description: 'Semantic snake_case ID (required for real elements, not for cameraUpdate)' },
              type: {
                type: 'string',
                enum: ['rectangle', 'ellipse', 'diamond', 'arrow', 'text', 'line', 'cameraUpdate', 'delete'],
                description: 'cameraUpdate and delete are pseudo-elements processed immediately during streaming.',
              },
              x: { type: 'number' },
              y: { type: 'number' },
              width: { type: 'number', description: 'For cameraUpdate: visible area width (must be 4:3 with height, e.g. 800)' },
              height: { type: 'number', description: 'For cameraUpdate: visible area height (must be 4:3, e.g. 600)' },
              ids: { type: 'string', description: 'For delete pseudo-element only: comma-separated semantic IDs to remove' },
              label: {
                description: 'Text label. On shapes: auto-centered. On arrows: edge label.',
                oneOf: [
                  { type: 'string' },
                  { type: 'object', properties: { text: { type: 'string' }, fontSize: { type: 'number' } }, required: ['text'] },
                ],
              },
              rounded: { type: 'boolean', description: 'Rounded corners. Use true for all labeled rectangles.' },
              endArrowhead: { type: 'string', enum: ['arrow', 'bar', 'dot', 'triangle'], description: 'Default: "arrow"' },
              startArrowhead: { type: 'string', enum: ['arrow', 'bar', 'dot', 'triangle'], description: 'Use for bidirectional arrows' },
              style: {
                type: 'object',
                properties: {
                  strokeColor: { type: 'string' },
                  backgroundColor: { type: 'string' },
                  roughness: { type: 'number', enum: [0, 1], description: 'Always 0.' },
                  strokeStyle: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
                  strokeWidth: { type: 'number', enum: [1, 2, 3] },
                  opacity: { type: 'number', description: '0-100. Use 30 for zone backgrounds.' },
                  fillStyle: { type: 'string', enum: ['solid', 'hachure', 'cross-hatch'], description: 'Default solid.' },
                },
              },
              startBinding: { type: 'string', description: 'Semantic ID of source element' },
              endBinding: { type: 'string', description: 'Semantic ID of target element' },
              startFixedPoint: {
                type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2,
                description: '[fx,fy]: left=[0,0.5] right=[1,0.5] top=[0.5,0] bottom=[0.5,1]',
              },
              endFixedPoint: {
                type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2,
                description: '[fx,fy] on the target element.',
              },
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
    description: 'Modify existing elements on the canvas by their semantic ID (move, resize, relabel, restyle).',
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
                      opacity: { type: 'number', description: '0-100' },
                      fillStyle: { type: 'string', enum: ['solid', 'hachure', 'cross-hatch'] },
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
    description: 'Remove elements from the canvas by semantic ID. Also removes arrows bound to deleted elements.',
    parameters: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, description: 'Semantic IDs to delete' },
      },
      required: ['ids'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_scene_summary',
    description: 'Get a text summary of all current elements on the canvas. Call this before making updates if unsure what exists.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'clear_canvas',
    description: 'Remove all elements from the canvas.',
    parameters: { type: 'object', properties: {} },
  },
  {
    type: 'function' as const,
    name: 'add_from_mermaid',
    description: 'Parse a Mermaid diagram syntax string and add the resulting elements to the canvas.',
    parameters: {
      type: 'object',
      properties: {
        syntax: { type: 'string', description: 'Valid Mermaid syntax, e.g. "graph LR\\n  A --> B"' },
      },
      required: ['syntax'],
    },
  },
  {
    type: 'function' as const,
    name: 'exa_search',
    description: 'Search the web to research a topic before drawing. Use this only when the topic is unfamiliar, niche, or needs current factual accuracy.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Specific search query, e.g. "JWT authentication flow steps RFC 7519"' },
      },
      required: ['query'],
    },
  },
]
