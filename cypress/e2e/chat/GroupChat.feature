Feature: Group Chat
  As a group member
  I want to chat with other group members in a group chat
  So that we can communicate within the group

  Background:
    Given the following "users" are in the database:
      | slug    | email              | password | id     | name          | termsAndConditionsAgreedVersion |
      | alice   | alice@example.org  | 1234     | alice  | Alice         | 0.0.4                          |
      | bob     | bob@example.org    | 4321     | bob    | Bob           | 0.0.4                          |
    And the following "groups" are in the database:
      | id           | name          | slug          | ownerId | template  | description                                                                                                        |
      | test-group   | Test Group    | test-group    | alice   | public    | This is a test group for e2e testing of the group chat feature. It needs to be long enough to pass validation.      |
      | second-group | Second Group  | second-group  | alice   | public    | This is a second test group for e2e testing of chat switching. It needs to be long enough to pass validation here.  |

  Scenario: Open group chat from group profile
    Given "bob" is a member of group "test-group"
    And I am logged in as "bob"
    And I navigate to page "/groups/test-group/test-group"
    When I click on the group chat button
    Then I see the group chat popup with name "Test Group"

  Scenario: Send a message in the group chat
    Given "bob" is a member of group "test-group"
    And I am logged in as "bob"
    And I navigate to page "/chat"
    When I open the group chat for "test-group"
    And I send the message "Hello Group!" in the chat
    Then I see the message "Hello Group!" in the chat

  Scenario: Receive a group chat notification
    Given "bob" is a member of group "test-group"
    And "alice" opens the group chat for "test-group"
    And I am logged in as "bob"
    And I navigate to page "/"
    And I see no unread chat messages in the header
    When "alice" sends a group chat message "Hello everyone!" to "test-group"
    Then I see 1 unread chat message in the header

  Scenario: Group room shows group icon before name in room list
    Given "bob" is a member of group "test-group"
    And "alice" opens the group chat for "test-group"
    And "alice" sends a group chat message "Hello group" to "test-group"
    And I am logged in as "bob"
    And I navigate to page "/chat"
    Then I see a group icon before "Test Group" in the room list

  Scenario: Switch floating chat from one group to another
    Given "bob" is a member of group "test-group"
    And "bob" is a member of group "second-group"
    And I am logged in as "bob"
    And I navigate to page "/groups/test-group/test-group"
    When I click on the group chat button
    Then I see the group chat popup with name "Test Group"
    When I navigate to page "/groups/second-group/second-group"
    And I click on the group chat button
    Then I see the group chat popup with name "Second Group"

  Scenario: A member who may only read sees the conversation without a way to write
    Given "bob" is a member of group "test-group"
    And the members of group "test-group" may "only read" its chat
    And "alice" opens the group chat for "test-group"
    And "alice" sends a group chat message "Read me" to "test-group"
    And I am logged in as "bob"
    And I navigate to page "/chat"
    When I open the group chat for "test-group"
    Then I see the message "Read me" in the chat
    And I see the message input shut in the chat

  Scenario: A member the group withholds its chat from is not offered it
    Given "bob" is a member of group "test-group"
    And the members of group "test-group" may "not read" its chat
    And I am logged in as "bob"
    When I navigate to page "/groups/test-group/test-group"
    Then I am not offered the group chat
