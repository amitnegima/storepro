# Seat and floor test cases

[Test index](README.md) · [Seats and floors spec](../SPEC_SEATS_FLOORS.md)

| ID | Setup and action | Expected result |
| --- | --- | --- |
| SEAT-01 | Configure two open floors; occupy a seat in one shift and view each shift and full-day availability. | Availability reflects occupied and open seats; full-day use conflicts with occupied shifts, while compatible distinct shifts can share a seat. |
| SEAT-02 | Lock a floor and attempt to choose or submit one of its seats. | The UI identifies the locked floor and the tenant backend rejects an assignment to it. |
| SEAT-03 | Submit two requests for the same seat and shift concurrently. | At most one assignment is saved; the other request receives a conflict and can choose another seat. |
| SEAT-04 | Block a seat or shift through settings and reload enrollment and dashboard. | The block persists and the affected availability is reflected consistently. |
| FLOOR-01 | Configure a destination with spare capacity and preview a move with active and pending members; confirm. | Preview shows assignments; confirmation moves the intended seat cells, updates floor locks and writes migration records without altering membership dates or payments. |
| FLOOR-02 | Preview a move with insufficient destination capacity, then try a stale preview after changing occupancy. | The move is rejected and member and floor data remain unchanged. |
| FLOOR-03 | Retry an already applied move with the same preview. | The result confirms the completed operation without moving or logging members a second time. |
| FLOOR-04 | Attempt to close the last open floor; then open another floor and retry. | Closing the last open floor is rejected; closing a floor is allowed when another remains open and other constraints are met. |
| FLOOR-05 | Move in both directions using configured prefixes and members sharing compatible shifts. | Seat mapping uses the destination configuration and preserves compatible assignments while leaving the required spare physical seat. |

Existing [floor move tests](../../../tests/library/library-floor-move.test.cjs) cover the move, retry, capacity, locks and compatible shifts in simulated Sheets. Browser rendering, real Sheets behavior and concurrent enrollment require separate checks.
