import { api, useData } from '../api.ts';
import { DataTable } from '../DataTable.tsx';
import { ErrorText, Field, Form, formatDate, PageHead, today } from '../ui.tsx';
import { money } from '../../../shared/constants.ts';

export function DayClose() {
  const { data, error, reload } = useData('/days');
  const closed = data?.history.find((d: any) => d.day === today());
  return (
    <>
      <PageHead title="Day close" sub="Count the drawer and save today's totals once" />
      <ErrorText>{error}</ErrorText>
      {data && (
        <section className="card">
          <div className="figures">
            {([['Bills', data.today.bills], ['Total sales', money(data.today.total)], ['Cash', money(data.today.cash)], ['Card', money(data.today.card)], ['Bank transfer', money(data.today.transfer)]] as const)
              .map(([label, value]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}
          </div>
          {closed ? <p className="notice">Today was closed by {closed.name}. Cash counted: {money(closed.counted)} (difference {money(closed.counted - closed.cash)}).</p> : (
            <Form submit="Close the day" onSubmit={async (_, v) => { if (!confirm('Close today? This can be done only once.')) return; await api('/days', 'POST', v); reload(); }}>
              <div className="row">
                <Field label="Cash counted in the drawer (Rs)"><input type="number" name="counted" min="0" step="0.01" required /></Field>
                <Field label="Note"><input name="note" maxLength={300} /></Field>
              </div>
            </Form>
          )}
        </section>
      )}
      <DataTable rows={data?.history} exportName="daily-closings" empty="No days closed yet." columns={[
        { label: 'Date', value: (d: any) => d.day, filter: 'date', render: (d: any) => formatDate(d.day) },
        { label: 'Bills', value: (d: any) => d.bills },
        { label: 'Total', value: (d: any) => d.total, render: (d: any) => money(d.total) },
        { label: 'Cash sales', value: (d: any) => d.cash, render: (d: any) => money(d.cash) },
        { label: 'Counted', value: (d: any) => d.counted, render: (d: any) => money(d.counted) },
        { label: 'Difference', value: (d: any) => d.counted - d.cash, render: (d: any) => money(d.counted - d.cash) },
        { label: 'Closed by', value: (d: any) => d.name, filter: 'select' },
        { label: 'Note', value: (d: any) => d.note },
      ]} />
    </>
  );
}
