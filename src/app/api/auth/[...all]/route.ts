import { errorResponse, withReadBody } from "@/server/http/responses";
import { getAuth } from "@/server/identity/auth";

export function GET(request: Request): Promise<Response> {
  return getAuth().handler(request);
}

export async function POST(request: Request): Promise<Response> {
  let bounded: Request;
  try {
    bounded = await withReadBody(request);
  } catch (error) {
    return errorResponse(error);
  }
  return getAuth().handler(bounded);
}
