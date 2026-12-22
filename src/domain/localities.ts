import type { City } from "./cities";
import type { Coordinates } from "./eta";

/**
 * Well-known neighbourhoods with approximate centre points, so a delivery address has coordinates
 * without calling a paid geocoder. ETAs are estimates and the interface says "about".
 */
export const LOCALITIES: Record<City, Record<string, Coordinates>> = {
  Bengaluru: {
    Indiranagar: { lat: 12.9719, lng: 77.6412 },
    Koramangala: { lat: 12.9352, lng: 77.6245 },
    Jayanagar: { lat: 12.9308, lng: 77.5838 },
    Malleshwaram: { lat: 13.0031, lng: 77.5643 },
    "HSR Layout": { lat: 12.9116, lng: 77.6389 },
  },
  Mumbai: {
    "Andheri West": { lat: 19.1364, lng: 72.8296 },
    "Bandra West": { lat: 19.0596, lng: 72.8295 },
    Powai: { lat: 19.1176, lng: 72.906 },
    Dadar: { lat: 19.0178, lng: 72.8478 },
    Chembur: { lat: 19.0522, lng: 72.9005 },
  },
  Delhi: {
    "Connaught Place": { lat: 28.6315, lng: 77.2167 },
    "Hauz Khas": { lat: 28.5494, lng: 77.2001 },
    "Karol Bagh": { lat: 28.6519, lng: 77.1909 },
    "Lajpat Nagar": { lat: 28.5677, lng: 77.2433 },
    "Rajouri Garden": { lat: 28.6415, lng: 77.1209 },
  },
  Hyderabad: {
    "Banjara Hills": { lat: 17.4126, lng: 78.4482 },
    "HITEC City": { lat: 17.4435, lng: 78.3772 },
    Secunderabad: { lat: 17.4399, lng: 78.4983 },
    Begumpet: { lat: 17.4447, lng: 78.4664 },
    Charminar: { lat: 17.3616, lng: 78.4747 },
  },
  Chennai: {
    "T. Nagar": { lat: 13.0418, lng: 80.2341 },
    Adyar: { lat: 13.0012, lng: 80.2565 },
    "Anna Nagar": { lat: 13.085, lng: 80.2101 },
    Mylapore: { lat: 13.0368, lng: 80.2676 },
    Nungambakkam: { lat: 13.0569, lng: 80.2425 },
  },
  Pune: {
    "Koregaon Park": { lat: 18.5362, lng: 73.894 },
    Kothrud: { lat: 18.5074, lng: 73.8077 },
    "Viman Nagar": { lat: 18.5679, lng: 73.9143 },
    Shivajinagar: { lat: 18.5308, lng: 73.8475 },
    Hadapsar: { lat: 18.5089, lng: 73.926 },
  },
};
