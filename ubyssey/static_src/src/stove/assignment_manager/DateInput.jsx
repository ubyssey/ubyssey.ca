import DatePicker from 'react-datepicker';

export default function DateInput ({date, handleUpdateDate, disabled, className, dateFormat= "MMM d, h a"}) {
  return <div className={className}><DatePicker
    disabled={disabled}
    selected={date ? new Date(date) : undefined}
    onChange={(newDate) => {
      handleUpdateDate(newDate)
    } }
    showTimeSelect
    timeFormat="h:mm aa"
    timeIntervals={60}
    timeCaption="time"
    dateFormat={dateFormat}
    placeholderText="Add deadline"
  /></div>;
};