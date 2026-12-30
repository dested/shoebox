declare module "*.woff2" {
  const url: string;
  export default url;
}
declare module "*.css";
declare module "world-atlas/countries-50m.json" {
  import type { Topology, GeometryCollection } from "topojson-specification";
  const topology: Topology<{ countries: GeometryCollection; land: GeometryCollection }>;
  export default topology;
}
