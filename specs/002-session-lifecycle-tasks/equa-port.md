# Equa Suite portable invariants

These rules port from T3 Code into Equa Suite without T3 UI chrome.

1. A durable agent inbox never settles, archives, deletes, or marks done.
2. Durability is an explicit agent-main identity, not a title prefix.
3. Every other session is one task and one tracking unit.
4. A task may pair to one tracker issue; pairing is optional.
5. Snooze, hide, background execution, and settle-without-done are not done.
6. Done requires a definition of done.
7. Done implies settled and archived; the task leaves the active list.
8. Archive requires a double-check.
9. Unarchive reopens the task as not done.
10. Converting a task to a durable agent clears done and disables settle.
11. Removing a durable agent returns an open task.
12. Spawned subagents are tasks and close independently of the durable inbox.

Identity types, routing occupancy, and Equa UI mapping belong to sibling slices.
