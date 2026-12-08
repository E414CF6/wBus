import {useMemo} from "react";
import type {CityFeatures} from "./types";
import {useCityContext} from "./context/CityContext";
import {WONJU_CITY_CODE, WONJU_DEFAULT_ROUTES} from "./routeBoundary";

/**
 * Returns functional policy features for a given city code.
 */
export function getCityFeatures(cityCode?: string | null): CityFeatures {
    const isWonju = cityCode === WONJU_CITY_CODE;

    return {
        hasDetailedTimetable: isWonju,
        hasRouteVariations: isWonju,
        defaultQuickRoutes: isWonju ? [...WONJU_DEFAULT_ROUTES] : [],
        defaultRoute: isWonju ? WONJU_DEFAULT_ROUTES[0] : null,
    };
}

/**
 * Hook to access current city feature flags in React components.
 */
export function useCityFeatures(): CityFeatures {
    const {currentCity} = useCityContext();
    return useMemo(() => getCityFeatures(currentCity?.code), [currentCity?.code]);
}
