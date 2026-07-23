import rawData from "../data/portfolio-data.json";
import type { PortfolioData } from "../types/portfolio";

const data = rawData as unknown as PortfolioData;

/**
 * Single hook through which every component reads portfolio content.
 * Nothing else in the app should import portfolio-data.json directly —
 * this keeps content access consistent and makes future data sources
 * (CMS, API) a one-file swap.
 */
export function usePortfolioData(): PortfolioData {
  return data;
}
