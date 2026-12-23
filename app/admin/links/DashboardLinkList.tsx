"use client";

import { useState, useTransition } from "react";
import { DragDropContext, Draggable, Droppable, type DropResult } from "@hello-pangea/dnd";
import { GripVertical } from "lucide-react";
import DeleteLinkButton from "@/components/DeleteLinkButton";
import { reorderDashboardLinks } from "./actions";

type DashboardLink = {
  id: number;
  title: string;
  url: string;
  description: string | null;
};

export default function DashboardLinkList({ links, classId, label, canManage }: {
  links: DashboardLink[];
  classId: number | null;
  label: string;
  canManage: boolean;
}) {
  const [items, setItems] = useState(links);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function onDragEnd({ source, destination }: DropResult) {
    if (!canManage || pending || !destination || source.index === destination.index) return;
    const previous = items;
    const reordered = [...items];
    const [moved] = reordered.splice(source.index, 1);
    reordered.splice(destination.index, 0, moved);
    setItems(reordered);
    setError("");
    startTransition(async () => {
      try {
        await reorderDashboardLinks(classId, reordered.map((item) => item.id));
      } catch (cause) {
        setItems(previous);
        setError(cause instanceof Error ? cause.message : "순서를 저장하지 못했습니다.");
      }
    });
  }

  return (
    <section className="min-w-0 space-y-3" aria-label={`${label} 링크 순서`} aria-busy={pending}>
      <h3 className="text-sm font-semibold text-indigo-600">{label}</h3>
      {canManage && <p className="text-xs text-slate-500">손잡이를 드래그하면 자동 저장됩니다. 키보드: Space → 방향키 → Space</p>}
      <p role="status" className="text-xs text-slate-500">{pending ? "순서 저장 중…" : ""}</p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <DragDropContext onDragEnd={onDragEnd} dragHandleUsageInstructions="Space 키로 카드를 선택하고 위아래 방향키로 이동한 뒤 Space 키로 놓으세요. Escape 키로 취소합니다.">
        <Droppable droppableId={`links-${classId ?? "common"}`} isDropDisabled={!canManage || pending}>
          {(provided) => (
            <div ref={provided.innerRef} {...provided.droppableProps} className="space-y-3">
              {items.map((item, index) => (
                <Draggable key={item.id} draggableId={String(item.id)} index={index} isDragDisabled={!canManage || pending}>
                  {(drag, snapshot) => (
                    <article ref={drag.innerRef} {...drag.draggableProps}
                      className={`flex gap-3 rounded-2xl border bg-white p-4 ${snapshot.isDragging ? "border-indigo-400 shadow-lg" : "border-slate-200"}`}>
                      {canManage && <button type="button" {...drag.dragHandleProps} disabled={pending}
                        aria-label={`${item.title} 순서 변경`}
                        className="self-start rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-600 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-40">
                        <GripVertical size={20} />
                      </button>}
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="text-xs font-semibold text-indigo-600">{label}</p>
                        <a href={item.url} target="_blank" rel="noopener noreferrer" className="break-words font-semibold hover:text-indigo-600">{item.title}</a>
                        <p className="break-words text-sm text-slate-500">{item.description}</p>
                        {canManage && <DeleteLinkButton linkId={item.id} disabled={pending} />}
                      </div>
                    </article>
                  )}
                </Draggable>
              ))}
              {provided.placeholder}
            </div>
          )}
        </Droppable>
      </DragDropContext>
    </section>
  );
}
