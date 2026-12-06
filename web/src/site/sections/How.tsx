import { SiteIcon } from "../icons";

const STEPS: { icon: string; title: string; body: string }[] = [
  { icon: "Camera", title: "拍一张", body: "拍清叶片或花朵，确认是什么植物，再查看养护建议。" },
  { icon: "Leaf", title: "建个档", body: "确认品种，起个名字，选放在南阳台、北卧室还是办公室。" },
  { icon: "Bell", title: "到点提醒", body: "为每一盆设置浇水、施肥、换盆或修剪提醒。" },
  { icon: "ChartLine", title: "看着它长", body: "用日记留住照片，记下株高和叶片数，回看生长曲线。" },
];

/** Section 04 — the four-step flow. */
export function How(): JSX.Element {
  return (
    <section className="section how" id="how" aria-labelledby="how-title">
      <div className="shell">
        <div className="sec-head reveal">
          <p className="kicker">04 / 怎么用</p>
          <h2 id="how-title">
            从一张照片，
            <br />
            到一棵活的植物。
          </h2>
          <p>四步，每一步都短。你不需要先学会养花，才能开始养花。</p>
        </div>

        <ol className="steps">
          {STEPS.map((step, index) => (
            <li className="step reveal" key={step.title}>
              <span className="step__no">{String(index + 1).padStart(2, "0")}</span>
              <span className="step__ico" data-icon={step.icon} data-size="22">
                <SiteIcon name={step.icon} size={22} />
              </span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}