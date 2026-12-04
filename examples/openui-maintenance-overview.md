# Maintenance overview

```janus
@openui
root = JanusRoot("Maintenance overview", [
  Stack([
    Row([
      Metric("Open faults", 12),
      Metric("Critical", 3),
      Metric("Awaiting parts", 5)
    ]),
    Card("Shift notes", [
      Badge("Inspection required"),
      Text("Line 2 has a recurring bearing temperature alarm."),
      Text("Confirm the lubrication check before returning the asset to service.")
    ])
  ])
])
```
