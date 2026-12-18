import { httpRouter } from "convex/server";
import { authComponent, createAuth } from "./auth";

const http = httpRouter();

// Better Auth endpoints at /api/auth/* (reached via the website's nginx).
authComponent.registerRoutes(http, createAuth);

export default http;
