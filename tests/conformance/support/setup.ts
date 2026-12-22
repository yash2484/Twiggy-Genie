import { afterAll } from "vitest";
import { closeClients } from "./diner";

afterAll(closeClients);
