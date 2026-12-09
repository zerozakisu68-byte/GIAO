import { investmentLeaderViews, type InvestmentRow } from '@giao/go-bridge'

/** Display order of the investment modal: best value, then lower cost, then id. */
export const compareInvestmentRows = (a: InvestmentRow, b: InvestmentRow): number =>
  (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.cost - b.cost || a.id.localeCompare(b.id)

/**
 * The leading `size` rows of every view the modal can show (all rows, the original team, each
 * replacement route of budget and replace runs alike), maintained one row at a time.
 */
export function leadingRows(size: number) {
  const boards = new Map<string, InvestmentRow[]>()
  return {
    offer(row: InvestmentRow) {
      for (const view of investmentLeaderViews(row)) {
        let board = boards.get(view)
        if (!board) boards.set(view, board = [])
        if (board.length >= size && compareInvestmentRows(row, board[board.length - 1]!) >= 0) continue
        const at = board.findIndex(r => compareInvestmentRows(row, r) < 0)
        board.splice(at < 0 ? board.length : at, 0, row)
        if (board.length > size) board.pop()
      }
    },
    /** Union of all boards, without duplicates. */
    rows(): InvestmentRow[] {
      const out = new Map<string, InvestmentRow>()
      for (const board of boards.values()) for (const row of board) out.set(row.id, row)
      return [...out.values()]
    },
  }
}
