import type { Editor } from '@tldraw/tldraw'

export async function getSceneSummary(_args: unknown, editor: Editor): Promise<string> {
  const shapes = editor.getCurrentPageShapes()
  if (shapes.length === 0) return 'Canvas is empty.'

  const lines: string[] = [`${shapes.length} shape(s) on canvas:`]

  for (const shape of shapes) {
    const id = shape.id.replace('shape:', '')
    const p = shape.props as Record<string, unknown>

    if (shape.type === 'geo') {
      const text = richTextToPlain(p.richText)
      lines.push(`  [${id}] ${p.geo} @ (${Math.round(shape.x)},${Math.round(shape.y)}) ${p.w}×${p.h}${text ? ` "${text}"` : ''} fill=${p.fill} color=${p.color}`)
    } else if (shape.type === 'text') {
      const text = richTextToPlain(p.richText)
      lines.push(`  [${id}] text @ (${Math.round(shape.x)},${Math.round(shape.y)}) "${text}"`)
    } else if (shape.type === 'arrow') {
      const text = richTextToPlain(p.richText)
      lines.push(`  [${id}] arrow${text ? ` "${text}"` : ''}`)
    } else {
      lines.push(`  [${id}] ${shape.type} @ (${Math.round(shape.x)},${Math.round(shape.y)})`)
    }
  }

  return lines.join('\n')
}

function richTextToPlain(richText: unknown): string {
  if (!richText) return ''
  // TL Draw rich text is a ProseMirror doc structure
  try {
    const doc = richText as { content?: Array<{ content?: Array<{ text?: string }> }> }
    return doc.content?.flatMap(block => block.content?.map(n => n.text ?? '') ?? []).join('') ?? ''
  } catch {
    return ''
  }
}
