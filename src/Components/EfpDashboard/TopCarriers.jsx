import { useState } from "react";
import { Modal } from "antd";
import { Icon } from "@iconify/react";
import ChartCard from "./ChartCard";
import { useChartRange, useRemote } from "./hooks";
import { fetchCarriers, rangeParams } from "./dashboardApi";
import styles from "./EfpDashboard.module.css";

const CARD_LIMIT = 10;
const ALL_LIMIT = 50;

const CarrierBars = ({ carriers }) => {
  const max = Math.max(1, ...carriers.map((c) => c.job_count));
  if (!carriers.length) return <div className={styles.empty}>No carriers in this period.</div>;
  return (
    <ul className={styles.barList}>
      {carriers.map((c) => (
        <li key={c.carrier_name} className={`${styles.barRow} ${styles.carrierRow}`}>
          <span className={styles.barName} title={c.carrier_name}>{c.carrier_name}</span>
          <span className={styles.barTrack}>
            <span className={styles.barFill} style={{ width: `${(c.job_count / max) * 100}%`, background: "#14a3b8" }} />
          </span>
          <span className={styles.barCount}>{c.job_count}</span>
        </li>
      ))}
    </ul>
  );
};

const TopCarriers = ({ baseParams, globalRange, refreshKey }) => {
  const [range, setRange] = useChartRange(globalRange);
  const [allOpen, setAllOpen] = useState(false);
  const chartParams = baseParams.view ? { ...baseParams, ...rangeParams(range) } : null;
  const { data: top } = useRemote(fetchCarriers, chartParams && { ...chartParams, limit: CARD_LIMIT }, refreshKey);
  const { data: all, loading: allLoading } = useRemote(
    fetchCarriers,
    allOpen && chartParams ? { ...chartParams, limit: ALL_LIMIT } : null,
    refreshKey,
  );
  const carriers = top?.carriers || [];

  const viewAll = (
    <button type="button" className={styles.ghostButton} onClick={() => setAllOpen(true)}>
      <Icon icon="mdi:arrow-expand" width={15} /> View All
    </button>
  );

  return (
    <>
      <ChartCard
        title="Top Carriers"
        note={`(Top ${CARD_LIMIT})`}
        range={range}
        onRangeChange={setRange}
        extraAction={viewAll}
      >
        {() => <CarrierBars carriers={carriers} />}
      </ChartCard>

      <Modal
        open={allOpen}
        onCancel={() => setAllOpen(false)}
        footer={null}
        width="min(760px, 94vw)"
        centered
        destroyOnHidden
        title="All Carriers"
      >
        <div className={styles.modalBody}>
          {all && !allLoading ? (
            <>
              <p className={styles.chartMeta}>
                {all.total_carriers ?? 0} carriers · {all.total_jobs ?? 0} jobs
                {all.unspecified ? ` · ${all.unspecified} without a carrier` : ""}
              </p>
              <CarrierBars carriers={all.carriers || []} />
            </>
          ) : (
            <div className={styles.empty}>Loading…</div>
          )}
        </div>
      </Modal>
    </>
  );
};

export default TopCarriers;
