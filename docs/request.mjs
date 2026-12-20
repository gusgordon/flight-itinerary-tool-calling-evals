// Offline request previews. Local decisions never produce an HTTP request.
const paths = {
  search_flights: '/api/fares/search',
  search_cheapest_dates: '/api/fares/cheapest-dates',
  get_booking_links: '/api/fares/booking-links'
}

export function restExample({ name, arguments: args }) {
  if (name === 'search_airports') {
    const query = { q: args.query }
    if (args.limit !== undefined) query.limit = args.limit
    return { method: 'GET', path: '/api/airports', query }
  }
  if (!Object.hasOwn(paths, name)) return null
  // max_results belongs to MCP. Limit the displayed itineraries in the REST client.
  const { max_results, ...body } = args
  return { method: 'POST', path: paths[name], body }
}
