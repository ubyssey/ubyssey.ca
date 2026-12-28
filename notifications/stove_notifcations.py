from webpush import send_user_notification
from django.contrib.auth import get_user_model
from datetime import datetime
from django.utils import timezone

from authors.models import AuthorPage

from dataclasses import dataclass
from abc import ABC, abstractmethod

class NotificationAction(ABC):

    @abstractmethod
    def getNotificationHeader(self) -> str:
        pass

    @abstractmethod
    def getNotificationBody(self) -> str:
        pass

    @abstractmethod
    def getStoryUrl(self) -> str:
        pass

@dataclass
class StoryCreated(NotificationAction):

    role: str
    story_title: str
    story_id: str 

    def getNotificationHeader(self) -> str:
        return "Story Created"
    
    def getNotificationBody(self) -> str:
        return f"You were assigned with the role: '{self.role}' in '{self.story_title}'."
    
    # the url the notfication redirects you to when you click on it
    def getStoryUrl(self) -> str:
        return f"/stove/page/{self.story_id}"

@dataclass   
class CommentAdded(NotificationAction):

    story_title: str
    story_id: str
    comment_body: str
    commenter: str  #full name of the individual who created the comment

    def getNotificationHeader(self) -> str:
        return f"{self.commenter} commented on '{self.story_title}'"
    
    def getNotificationBody(self):
        return f"\"{self.comment_body}\"\nYou received this notification because you are listed as a contributor to this story."

    def getStoryUrl(self) -> str:
        return f"/stove/page/{self.story_id}"    


@dataclass 
class StatusChange(NotificationAction):

    notif_body: str
    notif_header: str
    #story_id: str

    def __init__(self, prev_status, cur_status, story_title):
        if cur_status == 2:
            # notification set to filed
            self.notif_header = "Story filed"
            self.notif_body = f"'{story_title}' has been filed for edits."
        elif cur_status == 3:
            self.notif_header = "Story edited"
            self.notif_body = f"'{story_title}' has been returned with edits."
        elif prev_status == 2 and cur_status == 1:
            self.notif_header = "Story rejected"
            self.notif_body = f"'{story_title}' was not ready for edits and was rejected."
        else:
            raise print(f"{prev_status} to {cur_status} is not a valid notification status pattern")
        #self.story_id = story_id
        super().__init__()
        

    def getNotificationHeader(self):
        return self.notif_header
    
    def getNotificationBody(self):
        return self.notif_body
    
    def getStoryUrl(self):
        return f"/stove"  

@dataclass
class DailyDigest(ABC):

    headlines: list[str] #for now we'll just save it as a list of slugs

    def getFormattedHeadlines(self) -> str:

        if (not self.headlines):
            return "No articles due in the next 36 hours."

        parts = []

        for index, value in enumerate(self.headlines, start = 1):
            # important note, we can only fit 8 entries on the notification, 
            # so if expiring articles > 8 we'll make the last line tell them how many there are in addition
            if (index >= 8 and self.getStoryCount() > 8):
                remaining_entries = self.getStoryCount() - 7
                parts.append(f"and {remaining_entries} other articles. Check out Stove to see them all.")
                break
            entry = f"{index}: {value}"
            parts.append(entry)
        
        return "\n".join(parts)
    
    def getStoryCount(self) -> int:
        return len(self.headlines)
    
class EditorDigest(NotificationAction, DailyDigest):

    def __init__(self, headlines):
        NotificationAction.__init__(self)
        DailyDigest.__init__(self, headlines)
    
    def getNotificationHeader(self):
        return "Morning editing digest"
    
    def getNotificationBody(self):
        return f"You are assigned to edit {super().getStoryCount()} stories today: {super().getFormattedHeadlines()}"                

    def getStoryUrl(self):
        return f"/stove"  

class AuthorDigest(NotificationAction, DailyDigest):

    def __init__(self, headlines):
        NotificationAction.__init__(self)
        DailyDigest.__init__(self, headlines)
    
    def getNotificationHeader(self):
        return "Morning author digest"

    def getNotificationBody(self):
        return f"""You are assigned to write {super().getStoryCount()} stories today: \n\n{super().getFormattedHeadlines()}
                """
    
    def getStoryUrl(self):
        return f"/stove"  
    
class EditorDigest(NotificationAction, DailyDigest):

    def __init__(self, headlines):
        NotificationAction.__init__(self)
        DailyDigest.__init__(self, headlines)

    def getNotificationHeader(self):
        return "Morning editing digest"
    
    def getNotificationBody(self):
        return f"""You are assigned to edit {super().getStoryCount()} stories today: \n\n{super().getFormattedHeadlines()}
                """
    def getStoryUrl(self):
        return f"/stove"  
    
class DeadlineChanged(NotificationAction):

    headline: str
    deadline_type: str # string entirely equivalent the different description types in the NotificationDeadline 'description' field
    new_deadline: datetime

    def __init__(self, headline, deadline_type, new_deadline):
        NotificationAction.__init__(self)
        self.headline = headline
        self.deadline_type = deadline_type
        self.new_deadline = new_deadline

    def __get_pretty_date(self) :
        local_new_deadline = self.new_deadline.astimezone(timezone.get_current_timezone())
        return f'{local_new_deadline.strftime("%Y-%m-%d")} at {local_new_deadline.strftime("%I:%M %p")}'

    def getNotificationHeader(self):
        return "Deadline Changed"
    
    def getNotificationBody(self):
        return f"{self.deadline_type} deadline for {self.headline} was changed to {self.__get_pretty_date()}"
    
    def getStoryUrl(self):
        return super().getStoryUrl()

@dataclass 
class Deadline(NotificationAction):

    # This notification action handles both deadline nagging (the deadline_in_hours is < 0) and deadline reminders (deadline_in_hours >= 0)

    headline: str
    deadline_type: str # string entirely equivalent the different description types in the NotificationDeadline 'description' field
    deadline_in_hours: int

    @property
    def deadline(self) -> str:
        if (abs(self.deadline_in_hours) == 24):
            return "1 day"
        elif (abs(self.deadline_in_hours) > 24):
            return f"{abs(self.deadline_in_hours) // 24} days"
        elif(abs(self.deadline_in_hours) == 1):
            return "1 hour"
        else:
            return f"{abs(self.deadline_in_hours)} hours"

    def getNotificationHeader(self):
        if (self.deadline_in_hours < 0):
            return "Deadline nagger"
        elif (self.deadline_type == "Draft_in"):
            return f"Draft due in {self.deadline}"
        else:
            return f"{self.deadline_type} deadline in {self.deadline}"
    
    def getNotificationBody(self):
        if (self.deadline_in_hours < 0):
            return f"{self.deadline_type} deadline for '{self.headline}' was due {self.deadline} ago."
        elif (self.deadline_type == "Research"):
            return f"Research for '{self.headline}' is due in {self.deadline}."
        else:
            return f"{self.deadline_type} for '{self.headline}' are due in {self.deadline}."
        
    # TODO should bring you to the article itself.
    def getStoryUrl(self):
        return f"/stove"  

# note: we assume here that the Author full name is equivalent to the full name defined in wagtail account    
def send_stove_notification(author_id: str, notification_info: NotificationAction):
    
    username = AuthorPage.objects.get(id=author_id).full_name
    print(username)
    send_stove_notification_full(username, notification_info)

def send_stove_notification_full(author_full_name: str, notification_info: NotificationAction):
    first_name, _, last_name = author_full_name.partition(" ") # this looks ugly, should stop from single first names from crashing the server

    User = get_user_model()
    try:
        user = User.objects.get(first_name=first_name, last_name=last_name)
        payload = {
            "head": notification_info.getNotificationHeader(),
            "body": notification_info.getNotificationBody(),
            "url": notification_info.getStoryUrl()
        }
        send_user_notification(
            user=user,
            payload=payload,
            ttl=1000,
        )
    except User.DoesNotExist:
        print(f"Author name:{author_full_name} does not have a matching User account with this name. Failing to send notification silently.")

    print("notification fired")

# sends stove notification to all listed authors by their full name
def send_stove_notification_grouped(authors_full_name: list[str], notification_info: NotificationAction):
    for full_name in authors_full_name:
        send_stove_notification_full(full_name, notification_info)
