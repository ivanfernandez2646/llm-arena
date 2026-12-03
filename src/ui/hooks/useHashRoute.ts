import { useEffect, useState } from 'react';
import { DEFAULT_ROUTE, parseRoute, type Route } from '../domain/route';

export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(DEFAULT_ROUTE);

  useEffect(() => {
    function syncRoute() {
      setRoute(parseRoute(window.location.hash));
    }
    syncRoute();
    window.addEventListener('hashchange', syncRoute);
    return () => window.removeEventListener('hashchange', syncRoute);
  }, []);

  return route;
}
