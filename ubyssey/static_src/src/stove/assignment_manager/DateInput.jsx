import DatePicker from 'react-datepicker';
import "react-datepicker/dist/react-datepicker.css";

export default function DateInput ({date, handleUpdateDate, disabled, className, dateFormat= "MMM d, h a", placeholderText = "Add deadline"}) {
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
    placeholderText={placeholderText}
  /></div>;
};