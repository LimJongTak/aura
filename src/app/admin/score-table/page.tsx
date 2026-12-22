"use client";

import { useEffect, useMemo, useState } from "react";
import { ConsolePageSkeleton } from "@/components/ui/Skeleton";
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import {
  listActivityStandards,
  saveActivityStandards,
  scoreKey,
  standardScoreLabel,
} from "@/lib/firestore/activityStandards";
import { ACTIVITY_GROUPS, type ActivityGroup, type ActivityStandard } from "@/types/models";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/admin/PageHeader";
import { cn } from "@/lib/utils/cn";

/** 편집 중인 한 줄. 점수는 입력 중 빈 칸을 허용하려고 문자열로 들고 있다. */
interface Row {
  /** 화면 안에서만 쓰는 키 — 새 항목은 저장 전까지 Firestore ID가 없다. */
  key: string;
  id?: string;
  category: ActivityGroup;
  activityName: string;
  mileage: string;
  requiredDocs: string;
  scoreText: string;
  hidden: boolean;
}

const MAX_MILEAGE = 1000;

const toRow = (s: ActivityStandard): Row => ({
  key: s.id,
  id: s.id,
  category: s.category,
  activityName: s.activityName,
  mileage: String(s.mileage),
  requiredDocs: s.requiredDocs ?? "",
  scoreText: s.scoreText ?? "",
  hidden: s.hidden === true,
});

let newKeySeq = 0;

export default function AdminScoreTablePage() {
  const [original, setOriginal] = useState<ActivityStandard[] | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function load() {
    setLoadError(false);
    try {
      const list = await listActivityStandards();
      setOriginal(list);
      setRows(list.map(toRow));
    } catch {
      setLoadError(true);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const dirty = useMemo(() => {
    if (!original) return false;
    // 기존 항목의 key는 문서 ID와 같고, 새 항목은 줄 수가 달라지므로 줄 전체를 그대로 비교하면 된다.
    return JSON.stringify(rows) !== JSON.stringify(original.map(toRow));
  }, [rows, original]);

  // 저장하지 않은 수정이 있으면 페이지를 떠날 때 한 번 묻는다.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  function update(key: string, patch: Partial<Row>) {
    setMessage(null);
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function addRow(category: ActivityGroup) {
    setMessage(null);
    setRows((prev) => {
      const next = [...prev];
      // 같은 구분의 마지막 줄 바로 뒤에 넣는다.
      let at = -1;
      next.forEach((r, i) => r.category === category && (at = i));
      next.splice(at === -1 ? next.length : at + 1, 0, {
        key: `new-${++newKeySeq}`,
        category,
        activityName: "",
        mileage: "",
        requiredDocs: "사업단 확인",
        scoreText: "",
        hidden: false,
      });
      return next;
    });
  }

  function removeRow(key: string) {
    setMessage(null);
    setRows((prev) => prev.filter((r) => r.key !== key));
  }

  /** 같은 구분 안에서 위·아래 항목과 자리를 바꾼다. */
  function move(key: string, direction: -1 | 1) {
    setMessage(null);
    setRows((prev) => {
      const i = prev.findIndex((r) => r.key === key);
      let j = i + direction;
      while (j >= 0 && j < prev.length && prev[j].category !== prev[i].category) j += direction;
      if (i === -1 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  /** 구분을 바꾸면 새 구분의 맨 뒤로 옮긴다. */
  function changeCategory(key: string, category: ActivityGroup) {
    setMessage(null);
    setRows((prev) => {
      const row = prev.find((r) => r.key === key);
      if (!row) return prev;
      const rest = prev.filter((r) => r.key !== key);
      let at = -1;
      rest.forEach((r, i) => r.category === category && (at = i));
      rest.splice(at === -1 ? rest.length : at + 1, 0, { ...row, category });
      return rest;
    });
  }

  function validate(): string | null {
    const seen = new Set<string>();
    for (const r of rows) {
      const name = r.activityName.trim();
      if (!name) return `${r.category}: 활동명이 비어 있는 줄이 있어요.`;
      if (name.length > 80) return `"${name}" 활동명은 80자 이내로 적어주세요.`;
      if (!/^\d+$/.test(r.mileage.trim())) return `"${name}" 점수는 0 이상의 정수로 적어주세요.`;
      if (Number(r.mileage) > MAX_MILEAGE) return `"${name}" 점수는 ${MAX_MILEAGE}점 이하로 적어주세요.`;
      if (r.requiredDocs.trim().length > 100) return `"${name}" 증빙서류는 100자 이내로 적어주세요.`;
      if (r.scoreText.trim().length > 20) return `"${name}" 표시 문구는 20자 이내로 적어주세요.`;
      const key = scoreKey({ category: r.category, activityName: name });
      if (seen.has(key)) return `${r.category}에 "${name}" 활동이 두 번 있어요.`;
      seen.add(key);
    }
    if (rows.length === 0) return "점수표에 항목이 하나도 없어요.";
    return null;
  }

  async function handleSave() {
    const error = validate();
    if (error) {
      setMessage({ tone: "error", text: error });
      return;
    }
    const keep = new Set(rows.map((r) => r.id).filter(Boolean));
    const deletedIds = (original ?? []).map((s) => s.id).filter((id) => !keep.has(id));
    const renamed = (original ?? []).filter((s) => {
      const r = rows.find((x) => x.id === s.id);
      return r && (r.activityName.trim() !== s.activityName || r.category !== s.category);
    });
    const newlyHidden = (original ?? []).filter((s) => !s.hidden && rows.find((x) => x.id === s.id)?.hidden);
    const notes = [
      deletedIds.length > 0 ? `${deletedIds.length}개 항목 삭제` : "",
      renamed.length > 0 ? `${renamed.length}개 항목의 구분·활동명 변경` : "",
      newlyHidden.length > 0 ? `${newlyHidden.length}개 항목 숨김` : "",
    ].filter(Boolean);
    if (
      notes.length > 0 &&
      !confirm(
        `${notes.join(", ")}이 포함돼 있어요.\n이미 승인·지급된 마일리지 기록은 그대로 남고, 학생은 이제부터 바뀐 점수표로만 신청할 수 있어요. 저장할까요?`
      )
    )
      return;

    const order = new Map<ActivityGroup, number>();
    const drafts = rows.map((r) => {
      const n = order.get(r.category) ?? 0;
      order.set(r.category, n + 1);
      return {
        id: r.id,
        category: r.category,
        activityName: r.activityName.trim(),
        mileage: Number(r.mileage),
        requiredDocs: r.requiredDocs.trim(),
        scoreText: r.scoreText.trim(),
        hidden: r.hidden,
        order: n,
      };
    });

    setSaving(true);
    setMessage(null);
    try {
      await saveActivityStandards(drafts, deletedIds);
      await load();
      setMessage({ tone: "ok", text: "저장했어요. 홈 화면·마일리지 신청·일괄지급·프로그램 작성 화면에 바로 반영돼요." });
    } catch {
      setMessage({ tone: "error", text: "저장에 실패했어요. 잠시 후 다시 시도해주세요." });
    } finally {
      setSaving(false);
    }
  }

  if (loadError) {
    return (
      <div className="max-w-5xl">
        <PageHeader title="마일리지 점수표" />
        <p className="py-10 text-center text-sm text-danger">점수표를 불러오지 못했어요. 새로고침해 주세요.</p>
      </div>
    );
  }
  if (!original) return <ConsolePageSkeleton />;

  return (
    <div className="max-w-5xl">
      <PageHeader
        title="마일리지 점수표"
        description="활동별 마일리지 점수와 증빙서류를 관리해요. 홈 화면 점수표, 학생 마일리지 신청, 일괄지급, 프로그램 작성 화면이 모두 이 표를 씁니다."
        actions={
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!dirty || saving}
              onClick={() => {
                setRows(original.map(toRow));
                setMessage(null);
              }}
            >
              <RotateCcw size={16} /> 되돌리기
            </Button>
            <Button size="sm" disabled={!dirty || saving} onClick={handleSave}>
              <Save size={16} /> {saving ? "저장 중…" : "저장"}
            </Button>
          </div>
        }
      />

      {message && (
        <p
          className={cn(
            "mt-4 rounded-xl px-4 py-3 text-sm font-semibold",
            message.tone === "ok" ? "bg-success/10 text-success" : "bg-danger/10 text-danger"
          )}
        >
          {message.text}
        </p>
      )}
      {dirty && !message && (
        <p className="mt-4 rounded-xl bg-primary-light px-4 py-3 text-sm font-semibold text-primary-dark">
          저장하지 않은 수정이 있어요. &ldquo;저장&rdquo;을 눌러야 반영돼요.
        </p>
      )}

      <div className="mt-6 flex flex-col gap-5">
        {ACTIVITY_GROUPS.map((group) => {
          const groupRows = rows.filter((r) => r.category === group);
          const hiddenCount = groupRows.filter((r) => r.hidden).length;
          return (
            <Card key={group} className="p-0">
              <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
                <h2 className="font-bold">
                  {group} <span className="ml-1 text-xs font-semibold text-muted">{groupRows.length}개</span>
                  {hiddenCount > 0 && (
                    <span className="ml-1 text-xs font-semibold text-muted">· 숨김 {hiddenCount}개</span>
                  )}
                </h2>
                <Button size="sm" variant="outline" onClick={() => addRow(group)}>
                  <Plus size={14} /> 항목 추가
                </Button>
              </div>
              {groupRows.length === 0 ? (
                <p className="px-5 py-6 text-center text-xs text-muted">이 구분에는 항목이 없어요.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[800px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-border bg-surface text-xs text-muted">
                        <th className="w-16 px-3 py-2.5 font-semibold">순서</th>
                        <th className="px-3 py-2.5 font-semibold">세부 활동</th>
                        <th className="w-24 px-3 py-2.5 font-semibold">점수</th>
                        <th className="w-32 px-3 py-2.5 font-semibold">표시 문구</th>
                        <th className="w-48 px-3 py-2.5 font-semibold">증빙서류</th>
                        <th className="w-32 px-3 py-2.5 font-semibold">구분 이동</th>
                        <th className="w-20 px-3 py-2.5" />
                      </tr>
                    </thead>
                    <tbody>
                      {groupRows.map((r, i) => (
                        <tr
                          key={r.key}
                          className={cn("border-b border-border/70 last:border-0", r.hidden && "bg-surface opacity-60")}
                        >
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                aria-label="위로"
                                onClick={() => move(r.key, -1)}
                                disabled={i === 0}
                                className="text-muted hover:text-primary disabled:cursor-not-allowed disabled:opacity-30"
                              >
                                <ArrowUp size={15} />
                              </button>
                              <button
                                type="button"
                                aria-label="아래로"
                                onClick={() => move(r.key, 1)}
                                disabled={i === groupRows.length - 1}
                                className="text-muted hover:text-primary disabled:cursor-not-allowed disabled:opacity-30"
                              >
                                <ArrowDown size={15} />
                              </button>
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <Input
                              value={r.activityName}
                              onChange={(e) => update(r.key, { activityName: e.target.value })}
                              placeholder="예: 설명회 / 특강 참여"
                              maxLength={80}
                              className="py-2"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <Input
                              value={r.mileage}
                              onChange={(e) => update(r.key, { mileage: e.target.value.replace(/[^\d]/g, "") })}
                              inputMode="numeric"
                              placeholder="10"
                              className="py-2 text-right"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <Input
                              value={r.scoreText}
                              onChange={(e) => update(r.key, { scoreText: e.target.value })}
                              placeholder={r.mileage ? standardScoreLabel({ mileage: Number(r.mileage) }) : "예: 최대 20점"}
                              maxLength={20}
                              className="py-2"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <Input
                              value={r.requiredDocs}
                              onChange={(e) => update(r.key, { requiredDocs: e.target.value })}
                              placeholder="예: 자격증 사본"
                              maxLength={100}
                              className="py-2"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <select
                              value={r.category}
                              onChange={(e) => changeCategory(r.key, e.target.value as ActivityGroup)}
                              className="w-full rounded-xl border border-border bg-white px-2.5 py-2 text-sm outline-none focus:border-primary"
                            >
                              {ACTIVITY_GROUPS.map((g) => (
                                <option key={g} value={g}>
                                  {g}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center justify-center gap-2.5">
                              <button
                                type="button"
                                aria-label={r.hidden ? "다시 보이기" : "숨기기"}
                                title={r.hidden ? "숨김 해제 — 다시 보이기" : "숨기기 — 홈·학생 신청에서 빼기"}
                                onClick={() => update(r.key, { hidden: !r.hidden })}
                                className={cn("hover:text-primary", r.hidden ? "text-primary" : "text-muted")}
                              >
                                {r.hidden ? <EyeOff size={16} /> : <Eye size={16} />}
                              </button>
                              <button
                                type="button"
                                aria-label="삭제"
                                onClick={() => removeRow(r.key)}
                                className="text-muted hover:text-danger"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <p className="mt-5 text-xs leading-relaxed text-muted">
        · &ldquo;점수&rdquo;는 학생이 마일리지를 신청할 때 받는 점수예요. 학생은 이 점수 그대로만 신청할 수 있어요.
        <br />· &ldquo;표시 문구&rdquo;는 홈 화면 점수표에 점수 대신 보여줄 말이에요 (예: 최대 20점). 비워두면 &ldquo;10점&rdquo;처럼 점수가 보여요.
        <br />· 눈 아이콘으로 항목을 숨길 수 있어요. 숨긴 항목은 홈 화면 점수표·학생 마일리지 신청·프로그램 작성 화면에서 빠지고, 학생이 신청할 수 없어요. 일괄지급 화면에는 &ldquo;숨김&rdquo; 표시와 함께 남아요. 지우지 않으니 언제든 다시 보이게 할 수 있어요.
        <br />· 점수나 활동명을 바꿔도 이미 승인·지급된 마일리지는 바뀌지 않아요. 검토 중인 신청은 신청할 때의 점수로 남아 있어요.
      </p>
    </div>
  );
}
