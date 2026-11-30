import { deleteMenuItem, updateMenuItem } from "@/server/admin";
import { body, idParam, route } from "@/server/http";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const input = await body(request);
  return route(() => updateMenuItem(idParam(id), input));
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;
  return route(() => deleteMenuItem(idParam(id)));
}
