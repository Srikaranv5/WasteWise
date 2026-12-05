# Architecture

The Vite app runs entirely in the browser. `domain` contains data contracts, shared defaults, and geometry conversion. `engine` calculates city geometry, demand, historical forecasts, plans, events, and metrics. It imports domain and standard JavaScript only. `state` owns the current run and calls the engine. `app` connects feature views to state and controls navigation.

Leaflet and Three.js project the shared city and use the same selected bin. Replay consumes recorded routes and service intervals. Comparison runs two separate ledgers against one demand tape. Costs and emissions derive from completed activity and configurable assumptions.
