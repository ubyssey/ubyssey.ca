import { useState } from "react";

import MoreArticlesButton, {GROUPING_TYPES, ORDER, QUERY_TYPE} from "./MoreArticlesButton.jsx";

import { PencilOutline, Eye, LockClosed, LockOpen, PrintOutline, CloudUploadOutline} from 'react-ionicons'

import Skeleton from 'react-loading-skeleton'
import 'react-loading-skeleton/dist/skeleton.css'

import Deadline, {getDeadlineIcon, getEarliestUncompletedDeadline, getDeadlineByDescription} from "./Deadline.jsx";
import DateInput from "./DateInput.jsx";
import deadlineOptions from './DeadlineOptions.json'
import {updateArticleStatus, updateAuthors, updateBeat, updateDeadline, updatePlannedPrintPublish} from "./remoteManagement.js";
import BeatSelect from "./BeatSelect.jsx";
import {LinkOpenButton} from "./LinkInput.jsx";
import AuthorsSelect, {authorListContainsUser} from "./AuthorSelect.jsx";
import ArticleStatus from "./ArticleStatus.jsx";
import statuses from './statuses.json'
import {SIDEBAR_TYPES} from "./StorySidebar.jsx";
import { Tooltip } from "react-tooltip";
import LabelledToggle from "./components/LabelledToggle.jsx";
import SingleSelectDropdown from "./components/SingleSelectDropdown.jsx";
import TextInput from "./components/TextInput.jsx";
import { toast } from "react-toastify";


function ArticleRow({page, updatePage, selectedArticleId, setSelectedArticleId, setActiveSidebar, shownDate=SHOWN_DATE.DEADLINE}) {

    const lockedStatus = page.limited_access && (!userGroups.includes("Senior Masthead") && !authorListContainsUser(page.article_authors, currentUser))

    function setSidebar(mode) {
      setSelectedArticleId(page.pk)
      setActiveSidebar(mode)
    }

    return <article class={`article-row article-row--story article-status_${page.article_status} ${page.pk == selectedArticleId ? 'article-row__selected' : ''}`}>
      <div class="article-row--story__item article-row__top">
        <div className="article-row__top--button-panel">
                { !lockedStatus ? <>
                  <button className="slug-cell--edit-button" onClick={() => setSidebar(SIDEBAR_TYPES.EDIT)}><PencilOutline
                    color={'#00000'} 
                    height={"18px"}
                    width={"18px"}
                  /></button>
                  <button className="slug-cell--preview-button" onClick={() => setSidebar(SIDEBAR_TYPES.PREVIEW)}><Eye 
                    className
                    height={"18px"}
                    width={"18px"}/>
                  </button>
                  
                  <LinkOpenButton url={page.assignment_folder} className={"slug-cell--hyperlink-open"} iconSize={"18px"}/>
                  { page.limited_access &&
                    <LockOpen height={"18px"} width={"18px"} color={"#257e4d"}/>
                  }
                  </>
                  :
                  <LockClosed
                  height={"18px"}
                    width={"18px"}
                    color={"#dc4f3e"}/>
                }
              </div>
              
        <strong><a className={`article-row__top--link ${lockedStatus && 'article-row__top--link-disabled'}`} target="_blank" href={ lockedStatus || `${articleUrl.replace("1918", page.pk)}`}>
              {page["title"]}
              </a>
              </strong>
      </div>
      <div class="article-row--story__item article-row__authors">
        <AuthorsSelect 
              disabled = {page.live || lockedStatus}
              currentAuthors={page.article_authors} 
              handleUpdateAuthors={(newAuthorList) => updateAuthors(page, newAuthorList, statuses[page.article_status].role, updatePage)}
              authorType={statuses[page.article_status].role}
              isPublished={page.live}
              />
      </div>
      <div class="article-row--story__item article-row__deadline">
       <DateCell page={page} updatePage={updatePage} lockedStatus={lockedStatus} shownDate={shownDate}/>
      </div>
      <div class="article-row--story__item article-row__beat">
        <BeatSelect beat={page.category_page} updateBeat={(newBeat) => updateBeat(page, newBeat, updatePage)} disabled={page.live || lockedStatus}/>
      </div>
      <div class="article-row--story__item article-row__status">
        <ArticleStatus status={page["article_status"]} updateStatus={(newStatus) => updateArticleStatus(page, newStatus, updatePage)} disabled={page.live || lockedStatus}/>
      </div>

    </article>
}

function DateCell({page, updatePage, lockedStatus, shownDate}) {
  switch (shownDate) {
    case DATE_TYPES.WEB_PUBLISHING:
      return <PublishingDateCell page={page} updatePage={updatePage} lockedStatus={lockedStatus} isPrintPublishingDate={false}/>
    case DATE_TYPES.PRINT_PUBLISHING:
      return <PublishingDateCell page={page} updatePage={updatePage} lockedStatus={lockedStatus} isPrintPublishingDate={true}/>
    case DATE_TYPES.EARLIEST_PUBLISHING:
      console.log(`WEB: ${page.planned_web_publish_date} | PRINT: ${page.planned_print_publish_date} | COMPARE: ${page.planned_print_publish_date < page.planned_web_publish_date}`)
      return <PublishingDateCell page={page} updatePage={updatePage} lockedStatus={lockedStatus} isPrintPublishingDate={
        page.planned_web_publish_date === null || page.planned_print_publish_date < page.planned_web_publish_date
      }/>
    case DATE_TYPES.DEADLINE:
    default: 
      return <DeadlineCell page={page} updatePage={updatePage} lockedStatus={lockedStatus} />
  }

}

function PublishingDateCell({page, updatePage, lockedStatus, isPrintPublishingDate = false}) {

  function parseContent(content) {
    const plaintextBlocks = ["richtext", "dropcap"]
    let result = ""
    console.log(content)
    console.log(JSON.parse(content))
    for (const {type, value} of JSON.parse(content)) {
      if (plaintextBlocks.includes(type)) result += value + " ";
      else result += "-----=====-----\nBLOCK OF TYPE: " + type + "\n-----=====-----\n"
    }

    let issues = ""
    let processedResult = result

    // Missing space after link/bold/italic text
    if (result.search(/(\S\<\/(?:a|i|(?:strong)|(?:em))\>)([a-zA-Z]+)/g) >= 0) issues += "Missing space after link/bold/italic text\n"
    processedResult = processedResult.replaceAll(/(\S\<\/(?:a|i|(?:strong)|(?:em))\>)([a-zA-Z]+)/g, `$1\<span style="background-color: #ff0000;"\>$2\</span\>`)

    // Is the Ubyssey italicized
    processedResult = processedResult.replaceAll(/(?<!(<i|(em))>)The Ubyssey(?!(<\/i|(em)>))/g, `\<span style="background-color: #ff0000;"\>$&\</span\>`)

    // Missing space after period/comma
    if (result.search(/( [a-zA-Z]+(\.|,)[a-zA-Z]+)/g) >= 0) issues += "Missing space after period or comma\n"
    processedResult = processedResult.replaceAll(/( [a-zA-Z]+(\.|,)[a-zA-Z]+)/g, `\<span style="background-color: #ff0000;"\>$&\</span\>`)

    // Double space
    processedResult = processedResult.replaceAll(/( )( )+/g, ` `)

    copyToClipboard(processedResult, "body")
    if (issues !== "") alert("WARNINGS\n" + issues)
    return result
  }

  async function copyToClipboard(text, title) {
    const data = {
      "text/html": text,
      "stringtext/html": text,
      "text/plain": text.replaceAll("</p>", "\n").replace(/<\/?[a-z]+( ([#a-zA-Z0-9 ="\-:;/\.])*)?>/g, ''),
    };
    const htmlClipboardItem = new ClipboardItem(data);
    
    toast.promise(
      navigator.clipboard.write([htmlClipboardItem]),
      {
          pending: {
            render(){
              return "Copying " + title
            },
            position: 'bottom-left',
          },
          success: {
            render() {return `Copied ${title}`},
            autoClose: 2500},
          error: {
            render() {
              return "Failed to copy " + title
            }
          }
        }
      )
  }

  return <div className="deadline-cell--container">
          <DateInput 
            className='deadline-cell--date-input' 
            date={isPrintPublishingDate ? page.planned_print_publish_date : page.planned_web_publish_date} 
            handleUpdateDate={(newDate) => isPrintPublishingDate ? updatePlannedPrintPublish(page, newDate, updatePage) : updatePlannedWebPublish(page, newDate, updatePage)} 
            disabled={page.live || lockedStatus}/> 
              <div className='deadline-cell--extended-indicator'>{isPrintPublishingDate ? <PrintOutline width="25px" onClick={()=>console.log(parseContent(page.content))}/> : <CloudUploadOutline width="25px" />}</div>
          </div>
}

function DeadlineCell({page, updatePage, lockedStatus}) {
    let earliestIncompleteDeadline = getEarliestUncompletedDeadline(page)
    if (earliestIncompleteDeadline == null) {
      earliestIncompleteDeadline = getDeadlineByDescription(page, deadlineOptions.DRAFT_IN)
      if (earliestIncompleteDeadline == null) {
        earliestIncompleteDeadline = {description: deadlineOptions.DRAFT_IN, date: null}
      }
    }

  return <>
    <div className="deadline-cell--container">
              <DateInput className='deadline-cell--date-input' date={earliestIncompleteDeadline.date} handleUpdateDate={(newDate) => updateDeadline(page, {date: newDate, description: earliestIncompleteDeadline.description, completed: false}, updatePage)} disabled={page.live || lockedStatus}/> 
                 <div className='deadline-cell--extended-indicator' data-tooltip-id={`deadline-additional-${page.pk}`}>{getDeadlineIcon(earliestIncompleteDeadline)}</div>
              </div>
              
              <Tooltip
                id={`deadline-additional-${page.pk}`}
                place={'right'}
                style={{ 
                  backgroundColor: "#f6f6f6", 
                  color: "black", 
                  width: "300px", 
                  filter: 'drop-shadow(0px 4px 8px rgba(0, 0, 0, 0.2))',
                  zIndex: 100
                }}
                opacity={0.98}
                delayHide={150}
              >
                { page.deadline_list.length != 0 ?
                <Deadline
                  page={page}
                  updatePage={updatePage}
                  />
                  
                  : "Add a deadline for when this story's draft should be submitted" }
              </Tooltip>
  </>
}



function ArticleList({allPages, updatePage, selectedArticleId, setSelectedArticleId, setActiveSidebar, isLoading, shownDate = DATE_TYPES.DEADLINE, grouping = GROUPING_TYPES.NONE}) {
  let rows = {};
  for (const [id, page] of allPages) { // [id, page]
    let groupName;
    switch (grouping) {
      case GROUPING_TYPES.WEB_PUBLISHING:
        groupName = new Date(page.planned_web_publish_date).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })
        break;
      case GROUPING_TYPES.PRINT_PUBLISHING:
        groupName = new Date(page.planned_print_publish_date).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })
        break;
      case GROUPING_TYPES.NEAREST_PUBLISHING:
        if (!page.planned_print_publish_date) 
          groupName = new Date(page.planned_web_publish_date).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })
        else if (
          !page.planned_web_publish_date
          || new Date(page.planned_print_publish_date) < new Date(page.planned_web_publish_date)
        )  
          groupName = new Date(page.planned_print_publish_date).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })
        else         
          groupName = new Date(page.planned_web_publish_date).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })
        break; 
      case GROUPING_TYPES.NONE:
      default:
        groupName = "Stories"
    }

    if (!rows[groupName]) rows[groupName] = []
        rows[groupName].push(ArticleRow({updatePage: updatePage, page: page, selectedArticleId: selectedArticleId, setSelectedArticleId: setSelectedArticleId, setActiveSidebar: setActiveSidebar, shownDate: shownDate}))

    
  }

  if (Object.keys(rows).length == 0 && isLoading) return <div className="article-list"><Skeleton className={"article-list--skeleton"} height="4.5lh" width="100%" count={10}/></div>
  else if (Object.keys(rows).length == 0) return <div className="article-list">No articles found :(</div>

  return (
    <div className="article-list">
      {
        Object.keys(rows).map((key) => {
          return <>
            <h2>{key}</h2>
            {rows[key]}
          </>
        })
      }
    </div>
  )
}



function QueryFilterPanel({query, setQuery, isLoading, setDeferLoading}) {

  const orderingRadio = [
    {label: 'Last modified', value: ORDER.LAST_MODIFIED},
    {label: 'Nearest deadline', value: ORDER.NEXT_DEADLINE},
    {label: 'Nearest publishing date', value: ORDER.NEXT_PUBLISHING},
    {label: 'Web publishing', value: ORDER.WEB_PUBLISHING},
    {label: 'Print publishing', value: ORDER.PRINT_PUBLISHING}
  ]

  const viewRadio = [
    {label: 'List', value: ORDER.LAST_MODIFIED},
    {label: 'Calendar', value: ORDER.NEXT_DEADLINE}
  ]

  return <>
      <div className="query-panel">
        <div className="query-grouping">
        
         <SingleSelectDropdown 
          options={Object.values(statuses)}
          defaultState={[]}
          setState={(event) => setQuery({...query, [QUERY_TYPE.ARTICLE_STATUS]: event.value})}
          disabled={isLoading}
          isClearable={true}
          label={"STATUS"}
        />
        <SingleSelectDropdown 
          options={beatOptions}
          defaultState={[]}
          setState={(event) => setQuery({...query, [QUERY_TYPE.BEAT]: event.value})}
          disabled={isLoading}
          label={"BEAT"}
          isClearable={true}
        />
        <SingleSelectDropdown 
          options={authors}
          defaultState={[]}
          setState={(event) => setQuery({...query, [QUERY_TYPE.AUTHOR]: event.value})}
          disabled={isLoading}
          isClearable={true}
          label={"AUTHOR"}
        />
        <TextInput 
          label={"HEADLINE"}
          disabled={isLoading}
          onFocus={() => setDeferLoading(true)}
          onChange={(value) => setQuery({...query, [QUERY_TYPE.HEADLINE]: value})}
          onBlur={() => setDeferLoading(false)}
        />
        </div>
        {/* <h4>VIEW</h4> */}
        <div className="query-grouping">
        <SingleSelectDropdown 
          options={orderingRadio}
          defaultState={orderingRadio[0]}
          state={query[QUERY_TYPE.ORDER].label}
          setState={(event) => setQuery({...query, 
            [QUERY_TYPE.ORDER]: event.value, 
            [QUERY_TYPE.GROUPING]: 
              event.value === ORDER.WEB_PUBLISHING ? GROUPING_TYPES.WEB_PUBLISHING : 
              event.value === ORDER.PRINT_PUBLISHING ? GROUPING_TYPES.PRINT_PUBLISHING : 
              event.value === ORDER.NEXT_PUBLISHING ? GROUPING_TYPES.NEAREST_PUBLISHING : GROUPING_TYPES.NONE})}
          disabled={isLoading}
          label={"SORTING"}
        />
        <LabelledToggle
          label={"FILTER"}
          buttonText={"Include published"}
          state={query[QUERY_TYPE.INCLUDE_PUBLISHED]=="true"}
          setState={(event) => {setQuery({...query, [QUERY_TYPE.INCLUDE_PUBLISHED]: String(event)})}}
          disabled={isLoading}
        />
        {/* <SingleSelectDropdown 
          options={viewRadio}
          defaultState={viewRadio[0]}
          state={ordering.label}
          setState={(event) => setOrdering(event.value)}
          disabled={isLoading}
          label={"DISPLAY"}
        /> */}
        </div>
        {/* <button onClick={() => setQuery(DEFAULT_QUERY)}>Reset</button> */}
  </div>
  </>
}



/*
  query scema:
  { 
    QUERY_TYPE.AUTHOR: string (author name),
    QUERY_TYPE.STATUS: number (status number),
    QUERY_TYPE.ORDER: oneof ORDER,
    QUERY_TYPE.INCLUDE_PUBLISHED: boolean,
    QUERY_TYPE.BEAT: number (associated with beat)
    QUERY_TYPE.HEADLINE: string (partial headline query)
  }
*/

const DEFAULT_QUERY = {
    [QUERY_TYPE.ORDER]: ORDER.LAST_MODIFIED,
    [QUERY_TYPE.INCLUDE_PUBLISHED]: "false",
    [QUERY_TYPE.GROUPING]: GROUPING_TYPES.NONE
}

const DATE_TYPES = {
  DEADLINE: "deadline",
  EARLIEST_PUBLISHING: "earliest_publishing",
  PRINT_PUBLISHING: "print_publishing",
  WEB_PUBLISHING: "web_publishing"
}

const SHOWN_DATE = {
  [ORDER.LAST_MODIFIED]: DATE_TYPES.DEADLINE,
  [ORDER.NEXT_DEADLINE]: DATE_TYPES.DEADLINE,
  [ORDER.NEXT_PUBLISHING]: DATE_TYPES.EARLIEST_PUBLISHING,
  [ORDER.WEB_PUBLISHING]: DATE_TYPES.WEB_PUBLISHING,
  [ORDER.PRINT_PUBLISHING]: DATE_TYPES.PRINT_PUBLISHING
}



export default function StoryTable({updatePage, selectedArticleId, setSelectedArticleId, setActiveSidebar, clearPages, allPages, addPages}) {
  const [isLoading, setLoading] = useState(true);
  const [query, setQuery] = useState(DEFAULT_QUERY)
  const [deferLoading, setDeferLoading] = useState(false);


  return <><h1 className="story-table-title">{pageSection}</h1>
        <QueryFilterPanel 
          isLoading={isLoading}
          query={query}
          setQuery={setQuery}
          setDeferLoading={setDeferLoading}
          />
        <ArticleList allPages={allPages} 
          updatePage={updatePage}
          selectedArticleId={selectedArticleId}
          setSelectedArticleId={setSelectedArticleId}
          setActiveSidebar={setActiveSidebar}
          isLoading={isLoading}
          deferLoading={deferLoading}
          shownDate={SHOWN_DATE[query[QUERY_TYPE.ORDER]]}
          grouping={query[QUERY_TYPE.GROUPING]}/>
        <MoreArticlesButton 
          addPages={addPages} 
          clearPages={clearPages}
          pkInPages={(pk) => allPages.get(pk) != undefined } 
          isLoading={isLoading}
          setLoading={setLoading}
          query={query}
          deferLoading={deferLoading}
          currentPages={allPages}
          updatePage={updatePage}
          />
        </>
}