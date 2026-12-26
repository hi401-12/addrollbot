import { endpoint } from "@/lib/gateway";

export function POST(req: Request) {
  return endpoint(req, "export");
}
