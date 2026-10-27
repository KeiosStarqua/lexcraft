import { DownloadSimple, LinkSimple, ShareNetwork, UploadSimple } from '@phosphor-icons/react'
import { useId, useMemo, useRef } from 'react'
import { encodeBoardShare, MAX_SHARE_PAYLOAD_LENGTH, type Board } from '@/core'
import { buildEditorShareUrl } from '@/shared/board'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import { Input } from '@/shared/ui/input'
import { Label } from '@/shared/ui/label'
import { boardFileName, boardToJsonText, MAX_BOARD_FILE_BYTES, parseBoardFile } from './board-file'

export interface EditorNotice {
  kind: 'info' | 'error'
  text: string
}

interface SaveShareCardProps {
  board: Board
  onLoad: (board: Board) => void
  onNotice: (notice: EditorNotice) => void
}

function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

/** Save the board as a `.json` file, open one, or copy a link that carries the whole board. */
export function SaveShareCard({ board, onLoad, onNotice }: SaveShareCardProps) {
  const fileInput = useRef<HTMLInputElement>(null)
  const linkId = useId()
  const link = useMemo(
    () => buildEditorShareUrl(typeof window === 'undefined' ? '' : window.location.origin, encodeBoardShare(board)),
    [board],
  )
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

  const download = () => {
    downloadText(boardFileName(board), boardToJsonText(board))
    onNotice({ kind: 'info', text: `Saved ${boardFileName(board)}.` })
  }

  const openFile = async (file: File) => {
    if (file.size > MAX_BOARD_FILE_BYTES) {
      onNotice({ kind: 'error', text: 'That file is too large to be a Lexcraft board.' })
      return
    }
    const result = parseBoardFile(await file.text())
    if (result.ok) {
      onLoad(result.board)
      onNotice({ kind: 'info', text: `Opened ${file.name}. Undo brings your previous board back.` })
    } else {
      onNotice({ kind: 'error', text: `Could not open ${file.name}: ${result.error}.` })
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      onNotice({ kind: 'info', text: 'Link copied. Anyone who opens it gets this board in the editor.' })
    } catch {
      // No clipboard permission or no secure context: select the text so it can be copied by hand.
      const input = document.getElementById(linkId)
      if (input instanceof HTMLInputElement) input.select()
      onNotice({ kind: 'error', text: 'Could not copy automatically. The link is selected: copy it by hand.' })
    }
  }

  const share = async () => {
    try {
      await navigator.share({ title: 'Lexcraft board', text: 'A Lexcraft board', url: link })
    } catch (error) {
      // Dismissing the share sheet rejects with AbortError; that is not a failure.
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        onNotice({ kind: 'error', text: 'Sharing failed. Copy the link instead.' })
      }
    }
  }

  return (
    <Card>
      <CardTitle>Save and share</CardTitle>
      <CardDescription>
        Boards are saved as Board JSON v1 files. A link holds the whole board (about {MAX_SHARE_PAYLOAD_LENGTH}{' '}
        characters at most, so it fits any chat app) and works offline: nothing is uploaded.
      </CardDescription>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="button" variant="outline" onClick={download}>
          <DownloadSimple aria-hidden size={20} />
          Download .json
        </Button>
        <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
          <UploadSimple aria-hidden size={20} />
          Open .json file
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          tabIndex={-1}
          aria-label="Open a board file"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = '' // lets the same file be opened again
            if (file) void openFile(file)
          }}
        />
        <Button type="button" variant="outline" onClick={() => void copy()}>
          <LinkSimple aria-hidden size={20} />
          Copy share link
        </Button>
        {canShare ? (
          <Button type="button" variant="outline" onClick={() => void share()}>
            <ShareNetwork aria-hidden size={20} />
            Share…
          </Button>
        ) : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={linkId}>Share link ({link.length} characters)</Label>
        <Input
          id={linkId}
          readOnly
          value={link}
          onFocus={(event) => event.currentTarget.select()}
          className="font-mono text-sm"
        />
      </div>
    </Card>
  )
}
