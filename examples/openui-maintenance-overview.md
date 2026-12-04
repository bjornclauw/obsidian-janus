# Maintenance overview

This example uses the official OpenUI component vocabulary. It needs the official Janus
OpenUI component pack; until the pack loader and pack are available, the block reports
that component packs are not available.

```janus
@openui
root = Stack([
  Card([
    CardHeader("Maintenance overview"),
    BarChart(
      ["Mon", "Tue", "Wed", "Thu", "Fri"],
      [Series("Open faults", [12, 10, 9, 8, 7]), Series("Critical", [3, 2, 2, 1, 1])]
    )
  ]),
  Card([
    CardHeader("Shift notes"),
    TextContent("Line 2 has a recurring bearing temperature alarm."),
    Table([
      Col("Check", ["Lubrication", "Alignment"]),
      Col("Status", ["Open", "Planned"])
    ])
  ])
])
```
