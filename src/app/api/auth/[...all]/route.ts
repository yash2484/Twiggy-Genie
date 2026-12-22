import { errorResponse, withReadBody } from "@/server/http/responses";
import { getAuth } from "@/server/identity/auth";

async function handle(request: Request): Promise<Response> {
  try {
    const bounded = request.method === "POST" ? await withReadBody(request) : request;
    return await getAuth().handler(bounded);
  } catch (error) {
    return errorResponse(error);
  }
}

export { handle as GET, handle as POST };
