import { parseBoard, serializeBoard, type Board, type ParseBoardResult } from '@/core'

/** A board file is a few kilobytes at most; refuse anything bigger before reading it. */
export const MAX_BOARD_FILE_BYTES = 256 * 1024

/** Board JSON v1 text, pretty-printed with one row per line so files are easy to read and diff. */
export function boardToJsonText(board: Board): string {
  const { version, width, height, cells } = serializeBoard(board)
  const rows: string[] = []
  for (let y = 0; y < height; y += 1) {
    rows.push(`    ${cells.slice(y * width, (y + 1) * width).map((id) => JSON.stringify(id)).join(', ')}`)
  }
  return `{\n  "version": ${version},\n  "width": ${width},\n  "height": ${height},\n  "cells": [\n${rows.join(',\n')}\n  ]\n}\n`
}

export function boardFileName(board: Board): string {
  return `lexcraft-board-${board.width}x${board.height}.json`
}

/** Parses the text of an opened file as board JSON v1. */
export function parseBoardFile(text: string): ParseBoardResult {
  return parseBoard(text.replace(/^\uFEFF/, ''))
}
